<?php if ( ! defined('BASEPATH')) exit('No direct script access allowed');

/*
 * Interfaz movil (plantilla themes/admin/index_mobile.php).
 *
 * movil_menu() arma tambien el menu lateral de escritorio (themes/admin/index.php):
 * una pantalla nueva se agrega solo aqui. El menu no protege nada: cada
 * controlador exige su permiso con acceso_*.
 */

if (!function_exists('movil_menu')) {
	/**
	 * Secciones del menu movil segun los permisos de acceso_usuario().
	 * Cada item: [ruta, texto, icono font-awesome, descripcion corta].
	 */
	function movil_menu($acceso)
	{
		$secciones = array();

		$pagos = array(
			array('PM/reportePagos', 'Reporte de pago', 'fa-money', 'Pago semanal por trabajador'),
		);
		if (!empty($acceso['edita'])) {
			$pagos[] = array('PM/editarPM', 'Editar reportes de pago', 'fa-pencil-square-o', 'Corregir cierres de PM');
			$pagos[] = array('Operations/PM/PaymentAdjustment', 'Registrar ajustes', 'fa-plus-circle', 'Bonos, descuentos y deducciones');
			$pagos[] = array('Operations/PM/PaymentAdjustment/listAdjustments', 'Ver ajustes de pago', 'fa-list-alt', 'Ajustes registrados');
		}
		$pagos[] = array('Historiatarifas', 'Historial de tarifas', 'fa-history', 'Cambios de tarifa');
		$secciones[] = array('id' => 'pagos', 'titulo' => 'Pagos', 'icono' => 'fa-money', 'items' => $pagos);

		$secciones[] = array('id' => 'campo', 'titulo' => 'Campo', 'icono' => 'fa-leaf', 'items' => array(
			array('AM', 'Reporte de labores', 'fa-tasks', 'Labores AM registradas'),
			array('AM/pivotlabores', 'Pivot labores', 'fa-th', 'Resumen cruzado de labores'),
			array('Cosechacacao', 'Reporte de cosecha', 'fa-shopping-basket', 'Cosecha de cacao'),
			array('Cosechacacao/Resumen', 'Resumen jornales', 'fa-calendar-check-o', 'Jornales de cosecha'),
			array('Riego', 'Reporte de riego', 'fa-tint', 'Riegos registrados'),
		));

		$secciones[] = array('id' => 'poscosecha', 'titulo' => 'Poscosecha', 'icono' => 'fa-cubes', 'items' => array(
			array('Postharvest', 'Datos poscosecha', 'fa-cubes', 'Partidas y etapas'),
			array('Postharvest/Master', 'Reporte maestro', 'fa-file-text-o', 'Vista consolidada'),
		));

		if (!empty($acceso['maestras'])) {
			$global = !empty($acceso['admin_global']);
			$m = array(
				array('Personal', 'Personal', 'fa-users', 'Trabajadores'),
				array('Personal/roles', 'Roles', 'fa-tag', 'Roles del personal'),
				array('Personal/estado', 'Estado', 'fa-toggle-on', 'Estados del personal'),
			);
			if ($global) { $m[] = array('Tarea', 'Tareas', 'fa-check-square-o', 'Catálogo de tareas'); }
			$m[] = array('Subtarea', 'Subtareas', 'fa-list-ul', 'Subtareas y tarifas');
			if ($global) { $m[] = array('PmCostGroup', 'Grupos de costo', 'fa-object-group', 'Agrupación de costos'); }
			$m[] = array('Subtarea/tipoPago', 'Tipo de pago', 'fa-credit-card', 'Formas de pago');
			$m[] = array('Subtarea/unidadlabor', 'Unidades de labor', 'fa-balance-scale', 'Unidades de medida');
			if ($global) { $m[] = array('Finca', 'Fincas', 'fa-home', 'Haciendas'); }
			$m[] = array('Lote', 'Lotes', 'fa-map', 'Lotes por hacienda');
			$m[] = array('Modulo', 'Módulos', 'fa-th-large', 'Módulos por lote');
			if ($global) { $m[] = array('Cultivos', 'Cultivos', 'fa-pagelines', 'Tipos de cultivo'); }
			$m[] = array('Operations/PM/PaymentAdjustment/rateConversion', 'Factor conversión pagos', 'fa-exchange', 'Conversión de tarifas');
			$secciones[] = array('id' => 'maestros', 'titulo' => 'Maestros', 'icono' => 'fa-table', 'items' => $m);
		}

		if (!empty($acceso['admin_global'])) {
			$secciones[] = array('id' => 'admin', 'titulo' => 'Administración', 'icono' => 'fa-wrench', 'items' => array(
				array('Auth', 'Usuarios', 'fa-user', 'Usuarios y grupos'),
			));
		}

		return $secciones;
	}
}

if (!function_exists('movil_tabs')) {
	/** Pestañas de la barra inferior (la ultima, "Más", la arma la plantilla). */
	function movil_tabs()
	{
		return array(
			array('id' => 'inicio', 'ruta' => 'Inicio/movil', 'texto' => 'Inicio', 'icono' => 'fa-home', 'prefijos' => array('inicio')),
			array('id' => 'pagos', 'ruta' => 'PM/reportePagos', 'texto' => 'Pagos', 'icono' => 'fa-money', 'prefijos' => array('pm', 'operations', 'historiatarifas')),
			array('id' => 'labores', 'ruta' => 'AM', 'texto' => 'Labores', 'icono' => 'fa-tasks', 'prefijos' => array('am', 'riego')),
			array('id' => 'cosecha', 'ruta' => 'Cosechacacao', 'texto' => 'Cosecha', 'icono' => 'fa-shopping-basket', 'prefijos' => array('cosechacacao', 'postharvest')),
		);
	}
}

if (!function_exists('menu_uri')) {
	/**
	 * URI actual en minusculas, con las pantallas que no cuelgan de la ruta de su
	 * opcion del menu llevadas a ella: PM/editarPM redirige a PM/listarPM, y ver o
	 * editar un ajuste se abre desde el listado de ajustes.
	 */
	function menu_uri()
	{
		$CI =& get_instance();
		$uri = strtolower(trim($CI->uri->uri_string(), '/'));
		$ajustes = 'operations/pm/paymentadjustment/';
		$alias = array('pm/listarpm' => 'pm/editarpm');
		foreach (array('showreport', 'editbonusdiscount', 'editdeduction') as $pantalla) {
			$alias[$ajustes . $pantalla] = $ajustes . 'listadjustments/' . $pantalla;
		}
		foreach ($alias as $de => $a) {
			if (strpos($uri . '/', $de . '/') === 0) {
				return $a . substr($uri, strlen($de));
			}
		}
		return $uri;
	}
}

if (!function_exists('menu_estado')) {
	/**
	 * Para la plantilla de escritorio: opcion del menu a la que pertenece la
	 * pantalla (ruta en minusculas), si es su listado, y si hay que ponerle el
	 * boton Volver (un detalle o formulario que no trae uno propio arriba).
	 */
	function menu_estado($acceso)
	{
		$secciones = movil_menu($acceso);
		$item = movil_pantalla_actual($secciones);
		if (!$item) {
			return array('ruta' => '', 'grupo' => '', 'url' => '', 'texto' => '', 'listado' => false, 'volver' => false);
		}
		$grupo = '';
		foreach ($secciones as $s) {
			if (in_array($item, $s['items'], true)) {
				$grupo = $s['id'];
			}
		}
		$ruta = strtolower($item[0]);
		$resto = trim((string) substr(menu_uri(), strlen($ruta)), '/');
		// 'success/N' es el mismo listado con el aviso de guardado.
		$listado = (bool) preg_match('#^(index)?(/?success(/.*)?)?$#', $resto);
		$propio = strpos($ruta, 'auth') === 0
			|| in_array($resto, array('addbonusdiscount', 'adddeduction', 'editbonusdiscount', 'editdeduction'), true);

		// Opciones que son una accion: "Volver a Editar reportes de pago" no se entiende.
		$textos = array('pm/editarpm' => 'Volver al listado de pagos',
			'operations/pm/paymentadjustment/listadjustments' => 'Volver al listado de ajustes');
		$texto = isset($textos[$ruta]) ? $textos[$ruta] : 'Volver a ' . $item[1];

		// Una etapa de poscosecha se edita desde el detalle de su partida: vuelve ahi.
		if ($ruta === 'postharvest' && preg_match('#^[a-z]+/lot_number/(\d+)/(edit|read)/#', $resto, $m)) {
			return array('ruta' => $ruta, 'grupo' => $grupo, 'url' => site_url('Postharvest/index/read/' . $m[1]),
				'texto' => 'Volver a la partida', 'listado' => false, 'volver' => true, 'fijo' => true);
		}

		return array('ruta' => $ruta, 'grupo' => $grupo, 'url' => site_url($item[0]), 'texto' => $texto,
			'listado' => $listado, 'volver' => !$listado && !$propio, 'fijo' => false);
	}
}

if (!function_exists('movil_pantalla_actual')) {
	/**
	 * Item del menu que corresponde a la URL actual (el de ruta mas larga que
	 * sea prefijo de la URI), o NULL. Sirve para el titulo de la barra superior.
	 */
	function movil_pantalla_actual($secciones)
	{
		$uri = menu_uri();
		$mejor = null;
		$largo = -1;
		foreach ($secciones as $s) {
			foreach ($s['items'] as $it) {
				$ruta = strtolower($it[0]);
				if (($uri === $ruta || strpos($uri . '/', $ruta . '/') === 0) && strlen($ruta) > $largo) {
					$mejor = $it;
					$largo = strlen($ruta);
				}
			}
		}
		return $mejor;
	}
}
