<?php defined('BASEPATH') OR exit('No direct script access allowed');

/*
 * Filtros de 1 a n valores de los listados: supervisor[], lote[], modulo[],
 * estado[] y subtarea[] en la URL, tambien al Exportar e Imprimir. Los usan
 * igual la web y la plantilla movil (vista Crud/_filtros.php).
 *
 * Dentro de un filtro los valores se suman (lote 1 O lote 2); entre filtros se
 * cruzan (lote 1 Y supervisor X). Todo valor pasa a entero antes del SQL.
 */

if (!function_exists('filtros_pantalla')) {
	/**
	 * Que filtros tiene cada pantalla y sobre que columna. {t} = tabla.
	 * 'lista' = la columna guarda varios id separados por coma ("1,2").
	 */
	function filtros_pantalla($pantalla)
	{
		$pantallas = array(
			'am' => array(
				'tabla' => 'vw_lfp_reporte_am_base', 'fecha' => 'fecha', 'finca' => 'id_finca', 'lista' => true,
				'campos' => array('supervisor' => '{t}.supervisor_id', 'lote' => '{t}.lote_id', 'modulo' => '{t}.modulos',
					'estado' => '{t}.estado_id', 'subtarea' => '{t}.subtarea_id'),
			),
			'pm' => array(
				'tabla' => 'lfp_am', 'fecha' => 'fecha_proceso', 'finca' => 'finca_id', 'lista' => true,
				'extra' => "{t}.cierre_guid IS NOT NULL AND COALESCE({t}.cierre_origen, '') <> 'anulada'",
				'campos' => array('supervisor' => 'COALESCE({t}.responsable_cierre_id, {t}.responsable_id)', 'lote' => '{t}.lote_id',
					'modulo' => '{t}.modulos', 'estado' => '(SELECT fp.estado FROM z_personal fp WHERE fp.id = {t}.personal_id)',
					'subtarea' => '{t}.subtarea_id'),
			),
			'pagos' => array(
				'tabla' => 'vw_lfp_reporte_pm', 'fecha' => 'fecha', 'finca' => 'id_finca', 'lista' => true,
				'campos' => array('supervisor' => '{t}.supervisor_id', 'lote' => '{t}.lote', 'modulo' => '{t}.modulo',
					'estado' => '{t}.estado_id', 'subtarea' => '{t}.subtarea_id'),
			),
			'cosecha' => array(
				'tabla' => 'vw_lfp_cosecha_modulo', 'fecha' => 'fecha', 'finca' => 'finca_id',
				'campos' => array('supervisor' => '{t}.responsable_id', 'lote' => '{t}.lote_id', 'modulo' => '{t}.modulo_id',
					'subtarea' => '{t}.subtarea_id'),
			),
			// Supervisor y subtarea vienen agrupados en cada linea: no se filtran.
			'jornales' => array(
				'tabla' => 'vw_lfp_cosecha_resumen', 'fecha' => 'fecha', 'finca' => 'finca',
				'campos' => array('lote' => '{t}.lote', 'modulo' => '{t}.modulo_id'),
			),
			'riego' => array(
				'tabla' => 'lfp_riego', 'fecha' => 'fecha_proceso', 'finca' => 'finca_id',
				'campos' => array('supervisor' => '{t}.supervisor_id', 'lote' => '{t}.lote_id', 'modulo' => '{t}.modulo_id'),
			),
		);

		if (!isset($pantallas[$pantalla])) {
			return null;
		}

		$p = $pantallas[$pantalla];
		foreach ($p['campos'] as $clave => $columna) {
			$p['campos'][$clave] = str_replace('{t}', $p['tabla'], $columna);
		}
		$p['extra'] = isset($p['extra']) ? str_replace('{t}', $p['tabla'], $p['extra']) : '';
		$p['lista'] = !empty($p['lista']);

		return $p;
	}
}

if (!function_exists('filtros_elegidos')) {
	// Id elegidos en la URL para un filtro: enteros positivos, sin repetir.
	function filtros_elegidos($clave)
	{
		$valores = isset($_GET[$clave]) && is_array($_GET[$clave]) ? $_GET[$clave] : array();
		$ids = array();
		foreach ($valores as $v) {
			if (is_string($v) && ctype_digit($v) && (int) $v > 0) {
				$ids[(int) $v] = (int) $v;
			}
		}
		return array_values($ids);
	}
}

if (!function_exists('filtros_aplicar')) {
	// Agrega los filtros de la URL al listado, a Exportar y a Imprimir.
	function filtros_aplicar($crud, $pantalla)
	{
		if (!in_array($crud->getState(), array('list', 'success', 'export', 'ajax_list', 'ajax_list_info'), true)) {
			return;
		}

		$p = filtros_pantalla($pantalla);

		foreach ($p['campos'] as $clave => $columna) {
			$ids = filtros_elegidos($clave);
			if (!$ids) {
				continue;
			}

			if ($clave == 'modulo' && $p['lista']) {
				$partes = array();
				foreach ($ids as $id) {
					// CONVERT: la vista de pagos mezcla juegos de caracteres y FIND_IN_SET falla.
					$partes[] = "FIND_IN_SET('" . $id . "', CONVERT(" . $columna . " USING utf8)) > 0";
				}
				$crud->where('(' . implode(' OR ', $partes) . ')', null, false);
			} else {
				$crud->where($columna . ' IN (' . implode(',', $ids) . ')', null, false);
			}
		}
	}
}

if (!function_exists('filtros_query')) {
	// "?lote[]=1&..." para los enlaces de Exportar e Imprimir, o ''.
	function filtros_query()
	{
		$datos = array();
		foreach (array('supervisor', 'lote', 'modulo', 'estado', 'subtarea') as $clave) {
			$ids = filtros_elegidos($clave);
			if ($ids) {
				$datos[$clave] = $ids;
			}
		}
		return $datos ? '?' . http_build_query($datos) : '';
	}
}

if (!function_exists('filtros_datos')) {
	/**
	 * Lo que pinta Crud/_filtros.php, o NULL si la pantalla no los muestra.
	 * Las fechas y la hacienda se leen de la URL, igual que los listados.
	 */
	function filtros_datos($pantalla, $crud = null)
	{
		if ($crud !== null && !in_array($crud->getState(), array('list', 'success'), true)) {
			return null;
		}

		// AM filtra un solo dia: su fecha es fechaDesde.
		$desde = isset($_GET['fechaDesde']) ? $_GET['fechaDesde'] : null;
		$hasta = $pantalla == 'am' ? $desde : (isset($_GET['fechaHasta']) ? $_GET['fechaHasta'] : null);
		list($desde, $hasta) = fechas_rango($desde, $hasta);
		$finca = isset($_GET['id_finca']) && is_string($_GET['id_finca']) ? (int) $_GET['id_finca'] : 0;

		return array('pantalla' => $pantalla, 'filtros' => filtros_opciones($pantalla, $desde, $hasta, $finca));
	}
}

if (!function_exists('filtros_opciones')) {
	/**
	 * Opciones con registros en ese rango y hacienda:
	 * clave => array(titulo, opciones => array(array(id, texto), ...)).
	 */
	function filtros_opciones($pantalla, $desde, $hasta, $finca)
	{
		$CI =& get_instance();
		$p = filtros_pantalla($pantalla);
		$t = $p['tabla'];

		$columnas = array();
		$ids = array();
		foreach ($p['campos'] as $clave => $columna) {
			$columnas[] = $columna . ' AS f_' . $clave;
			$ids[$clave] = array();
		}

		$sql = 'SELECT DISTINCT ' . implode(', ', $columnas) . ' FROM ' . $t
			. ' WHERE ' . $t . '.' . $p['fecha'] . ' >= ' . $CI->db->escape($desde)
			. ' AND ' . $t . '.' . $p['fecha'] . ' < ' . $CI->db->escape(date('Y-m-d', strtotime($hasta . ' +1 day')));
		if ($p['extra'] !== '') {
			$sql .= ' AND ' . $p['extra'];
		}
		if ($finca > 0) {
			$sql .= ' AND ' . $t . '.' . $p['finca'] . ' = ' . (int) $finca;
		}
		if (acceso_fincas() !== null) {
			$sql .= ' AND ' . $t . '.' . $p['finca'] . ' IN (' . acceso_fincas_sql() . ')';
		}

		foreach ($CI->db->query($sql)->result_array() as $fila) {
			foreach ($ids as $clave => $x) {
				foreach (explode(',', (string) $fila['f_' . $clave]) as $id) {
					if ((int) $id > 0) {
						$ids[$clave][(int) $id] = true;
					}
				}
			}
		}

		$titulos = array('supervisor' => 'Supervisor', 'lote' => 'Lote', 'modulo' => 'Módulos',
			'estado' => 'Estado del trabajador', 'subtarea' => 'Subtarea');
		$filtros = array();
		foreach ($ids as $clave => $x) {
			$filtros[$clave] = array('titulo' => $titulos[$clave], 'opciones' => filtros_textos($clave, array_keys($x)));
		}

		return $filtros;
	}
}

if (!function_exists('filtros_textos')) {
	// Texto de cada id, ya ordenado. Si aparecen varias haciendas el lote lleva la suya:
	// "Lote 1" existe en las dos.
	function filtros_textos($clave, $ids)
	{
		if (!$ids) {
			return array();
		}

		$CI =& get_instance();
		switch ($clave) {
			case 'supervisor':
				$CI->db->select('id, nombre AS texto')->from('z_personal');
				break;
			case 'estado':
				$CI->db->select('id, descripcion_estado AS texto')->from('z_personal_estado');
				break;
			case 'subtarea':
				$CI->db->select('id, nombre_subtarea AS texto, codigo_subtarea AS codigo')->from('z_subtarea');
				break;
			case 'lote':
				$CI->db->select('z_lote.id, z_lote.lote, z_finca.nombre AS finca')->from('z_lote')
					->join('z_finca', 'z_finca.id = z_lote.finca_id');
				break;
			case 'modulo':
				$CI->db->select('z_modulo.id, z_modulo.modulo, z_lote.lote, z_finca.nombre AS finca')->from('z_modulo')
					->join('z_lote', 'z_lote.id = z_modulo.lote_id')
					->join('z_finca', 'z_finca.id = z_lote.finca_id');
				break;
		}

		$tabla = array('supervisor' => 'z_personal', 'estado' => 'z_personal_estado', 'subtarea' => 'z_subtarea',
			'lote' => 'z_lote', 'modulo' => 'z_modulo');
		$filas = $CI->db->where_in($tabla[$clave] . '.id', $ids)->get()->result();

		$fincas = array();
		foreach ($filas as $f) {
			if (isset($f->finca)) {
				$fincas[$f->finca] = true;
			}
		}
		$varias = count($fincas) > 1;

		$textos = array();
		$veces = array();
		foreach ($filas as $f) {
			if ($clave == 'lote' || $clave == 'modulo') {
				$texto = is_numeric($f->lote) ? 'Lote ' . $f->lote : $f->lote;
				$texto = ($varias ? $f->finca . ' · ' : '') . $texto . ($clave == 'modulo' ? ' · Módulo ' . $f->modulo : '');
			} else {
				$texto = trim((string) $f->texto);
			}
			$textos[(int) $f->id] = $texto;
			$veces[$texto] = isset($veces[$texto]) ? $veces[$texto] + 1 : 1;
		}

		// Hay subtareas distintas con el mismo nombre: se distinguen por su codigo.
		if ($clave == 'subtarea') {
			foreach ($filas as $f) {
				if ($veces[$textos[(int) $f->id]] > 1) {
					$textos[(int) $f->id] .= ' (' . ($f->codigo !== null && $f->codigo !== '' ? $f->codigo : $f->id) . ')';
				}
			}
		}

		natcasesort($textos);
		$opciones = array();
		foreach ($textos as $id => $texto) {
			$opciones[] = array('id' => $id, 'texto' => $texto);
		}
		return $opciones;
	}
}
