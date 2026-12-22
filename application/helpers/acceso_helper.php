<?php defined('BASEPATH') OR exit('No direct script access allowed');

/*
 * Rol y hacienda del usuario web.
 *   grupo 1 Admin global | 2 Supervisor | 3 Operador (solo lectura) | 4 Admin hacienda
 *
 * Haciendas (migracion 07): un usuario que no es admin global tiene 1..n
 * haciendas en users_finca, o todas (users.finca_id NULL y sin filas). Si
 * tiene mas de una, elige en la barra superior cual mira: una sola o "todas
 * las mias" (sesion 'finca_activa'). El admin (grupo 1) es global siempre.
 *
 * DOS LECTURAS, NO CONFUNDIRLAS:
 *   acceso_fincas() -> NULL = sin filtro | array de ids = filtrar por esas.
 *   acceso_finca()  -> el id cuando el filtro es UNA sola hacienda, si no NULL.
 * acceso_finca() === NULL ya NO significa "sin filtro": con dos haciendas de
 * tres tambien es NULL. Para decidir si se filtra, siempre acceso_fincas().
 */

if (!function_exists('acceso_usuario')) {
	function acceso_usuario($refrescar = false)
	{
		static $cache = null;

		if ($cache !== null && !$refrescar) {
			return $cache;
		}

		$CI =& get_instance();
		$CI->load->library('ion_auth');

		$acceso = array(
			'grupo' => 0,
			'finca' => null,          // una sola hacienda efectiva, o NULL
			'finca_nombre' => null,
			'fincas' => null,         // filtro efectivo: NULL = todas
			'permitidas' => null,     // asignadas al usuario: NULL = todas
			'opciones_finca' => array(), // id => nombre, lo que puede elegir
			'finca_activa' => null,   // la elegida en la barra, NULL = todas las suyas
			'elige_finca' => false,
			'etiqueta_finca' => 'Todas las haciendas',
		);

		if ($CI->ion_auth->logged_in()) {
			$usuario = $CI->ion_auth->user()->row();
			$grupo = $CI->ion_auth->get_users_groups()->row();

			$acceso['grupo'] = $grupo ? (int) $grupo->id : 0;

			if ($acceso['grupo'] != 1 && $usuario) {
				$acceso['permitidas'] = acceso_fincas_asignadas($usuario);

				$CI->db->select('id, nombre')->order_by('id');
				if ($acceso['permitidas'] !== null) {
					$CI->db->where_in('id', $acceso['permitidas'] ? $acceso['permitidas'] : array(0));
				}
				foreach ($CI->db->get('z_finca')->result() as $f) {
					$acceso['opciones_finca'][(int) $f->id] = $f->nombre;
				}

				$activa = $CI->session->userdata('finca_activa');
				$activa = ($activa !== null && isset($acceso['opciones_finca'][(int) $activa])) ? (int) $activa : null;
				$acceso['elige_finca'] = count($acceso['opciones_finca']) > 1;

				if (count($acceso['opciones_finca']) == 1) {
					$acceso['fincas'] = array_keys($acceso['opciones_finca']);
				} elseif ($activa !== null) {
					$acceso['finca_activa'] = $activa;
					$acceso['fincas'] = array($activa);
				} elseif ($acceso['permitidas'] !== null) {
					// Ninguna valida (fila huerfana): filtro que no deja pasar nada.
					$acceso['fincas'] = $acceso['opciones_finca'] ? array_keys($acceso['opciones_finca']) : array(0);
				}

				if ($acceso['fincas'] !== null && count($acceso['fincas']) == 1 && isset($acceso['opciones_finca'][$acceso['fincas'][0]])) {
					$acceso['finca'] = $acceso['fincas'][0];
					$acceso['finca_nombre'] = $acceso['opciones_finca'][$acceso['finca']];
					$acceso['etiqueta_finca'] = $acceso['finca_nombre'];
				} elseif ($acceso['permitidas'] !== null) {
					$acceso['etiqueta_finca'] = 'Mis haciendas';
				}
			}
		}

		$acceso['admin_global'] = $acceso['grupo'] == 1;
		$acceso['maestras'] = in_array($acceso['grupo'], array(1, 4));
		$acceso['edita'] = in_array($acceso['grupo'], array(1, 2, 4));

		return $cache = $acceso;
	}
}

// Haciendas asignadas: NULL = todas, si no array de ids (puede venir vacio).
if (!function_exists('acceso_fincas_asignadas')) {
	function acceso_fincas_asignadas($usuario)
	{
		$CI =& get_instance();
		$ids = array();

		if ($CI->db->table_exists('users_finca')) {
			$filas = $CI->db->select('finca_id')->where('user_id', (int) $usuario->id)->get('users_finca')->result();
			foreach ($filas as $f) {
				$ids[] = (int) $f->finca_id;
			}
		}

		if ($ids) {
			return $ids;
		}
		// Sin filas: manda users.finca_id (antes de la migracion 07, o "todas").
		return (isset($usuario->finca_id) && $usuario->finca_id !== null) ? array((int) $usuario->finca_id) : null;
	}
}

if (!function_exists('acceso_fincas')) {
	function acceso_fincas()
	{
		$acceso = acceso_usuario();
		return $acceso['fincas'];
	}
}

if (!function_exists('acceso_finca')) {
	function acceso_finca()
	{
		$acceso = acceso_usuario();
		return $acceso['finca'];
	}
}

// "1,2" para armar IN (...). Solo enteros: va directo al SQL.
if (!function_exists('acceso_fincas_sql')) {
	function acceso_fincas_sql()
	{
		$fincas = acceso_fincas();
		return $fincas === null ? '' : implode(',', array_map('intval', $fincas));
	}
}

if (!function_exists('acceso_fincas_nombres')) {
	function acceso_fincas_nombres()
	{
		$acceso = acceso_usuario();
		if ($acceso['fincas'] === null) {
			return null;
		}
		$nombres = array();
		foreach ($acceso['fincas'] as $id) {
			if (isset($acceso['opciones_finca'][$id])) {
				$nombres[] = $acceso['opciones_finca'][$id];
			}
		}
		return $nombres ? $nombres : array('');
	}
}

if (!function_exists('acceso_puede')) {
	function acceso_puede($permiso)
	{
		$acceso = acceso_usuario();
		return !empty($acceso[$permiso]);
	}
}

if (!function_exists('acceso_exigir')) {
	function acceso_exigir($permiso)
	{
		if (!acceso_puede($permiso)) {
			redirect('/', 'refresh');
		}
	}
}

// Pisa cualquier parametro de finca que llegue por la URL o el formulario:
// ocultar el selector no alcanza, se puede escribir ?id_finca=2 a mano.
// Con una sola hacienda se fija esa. Con varias, un valor ajeno pasa a 0: en
// los combos de reporte 0 es "todas mis haciendas" (el CRUD y los modelos ya
// filtran por acceso_fincas()), y en un alta o edicion 0 no es de las suyas,
// asi que acceso_crud_finca lo rechaza con mensaje en vez de guardarlo en otra.
if (!function_exists('acceso_forzar_parametros')) {
	function acceso_forzar_parametros()
	{
		$fincas = acceso_fincas();

		if ($fincas === null) {
			return;
		}

		$unica = count($fincas) == 1;

		if ($unica) {
			$_GET['id_finca'] = $fincas[0];
		}

		$reemplazo = $unica ? $fincas[0] : 0;

		foreach (array('farm', 'farmId', 'farm_id', 'farm_id_post', 'finca_id', 'id_finca') as $clave) {
			if (isset($_GET[$clave]) && acceso_parametro_ajeno($_GET[$clave], $fincas, $unica)) {
				$_GET[$clave] = $reemplazo;
			}
			if (isset($_POST[$clave]) && acceso_parametro_ajeno($_POST[$clave], $fincas, $unica)) {
				$_POST[$clave] = $reemplazo;
			}
		}
	}
}

if (!function_exists('acceso_parametro_ajeno')) {
	function acceso_parametro_ajeno($valor, $fincas, $unica)
	{
		if (is_array($valor)) {
			return false;
		}
		if ($unica) {
			return true;
		}
		$id = (int) $valor;
		return $id !== 0 && !in_array($id, $fincas, true);
	}
}

/*
 * Restringe un Grocery CRUD a las haciendas del usuario: filtra el listado y
 * rechaza edit/read/update/delete de un registro ajeno escribiendo el id en la URL.
 * $condicion es SQL con {t} = tabla y {f} = finca, p. ej. '{t}.finca_id = {f}'.
 * "= {f}" se convierte en "IN (...)", asi las condiciones existentes sirven
 * igual con una o con varias haciendas.
 */
if (!function_exists('acceso_crud')) {
	function acceso_crud($crud, $tabla, $condicion, $pk = 'id')
	{
		if (acceso_fincas() === null) {
			return;
		}

		$lista = acceso_fincas_sql();
		$sql = str_replace(array('= {f}', '{t}', '{f}'), array('IN (' . $lista . ')', $tabla, $lista), $condicion);
		$crud->where($sql, null, false);

		$ids = array();
		$state = $crud->getState();

		if (in_array($state, array('edit', 'read', 'clone', 'update', 'update_validation', 'delete', 'success'))) {
			$info = $crud->getStateInfo();
			if (isset($info->primary_key)) {
				$ids[] = $info->primary_key;
			}
		} elseif ($state == 'delete_multiple') {
			$ids = isset($_POST['ids']) ? (array) $_POST['ids'] : array();
		}

		$CI =& get_instance();

		foreach ($ids as $id) {
			$n = $CI->db->where($tabla . '.' . $pk, $id)->where($sql, null, false)->count_all_results($tabla);
			if ($n == 0) {
				alerta_crud_error($crud, 'Este registro es de otra hacienda: no tiene acceso a el.');
			}
		}
	}
}

// Para tablas con columna de finca propia: filtra, deja solo sus haciendas en
// el selector y valida al guardar. Con una sola hacienda la fija venga lo que
// venga en el POST; con varias exige que elija una de las suyas.
if (!function_exists('acceso_crud_finca')) {
	function acceso_crud_finca($crud, $tabla, $columna)
	{
		$fincas = acceso_fincas();

		if ($fincas === null) {
			return;
		}

		acceso_crud($crud, $tabla, '{t}.' . $columna . ' = {f}');
		$crud->set_relation($columna, 'z_finca', 'nombre', 'id IN (' . acceso_fincas_sql() . ')');

		if (in_array($crud->getState(), array('insert', 'insert_validation', 'update', 'update_validation'))) {
			if (count($fincas) == 1) {
				$_POST[$columna] = $fincas[0];
			} elseif (!isset($_POST[$columna]) || !in_array((int) $_POST[$columna], $fincas, true)) {
				alerta_crud_error($crud, 'Elija una de sus haciendas.');
			}
		}
	}
}

if (!function_exists('acceso_lotes_sql')) {
	function acceso_lotes_sql()
	{
		$lista = acceso_fincas_sql();
		return $lista === '' ? 'SELECT id FROM z_lote' : 'SELECT id FROM z_lote WHERE finca_id IN (' . $lista . ')';
	}
}

// Rechaza un lote de otra hacienda en el POST (Modulo, Riego, PM).
if (!function_exists('acceso_validar_lote')) {
	function acceso_validar_lote($crud, $campo = 'lote_id')
	{
		$fincas = acceso_fincas();

		if ($fincas === null || !in_array($crud->getState(), array('insert', 'insert_validation', 'update', 'update_validation'))) {
			return;
		}

		$CI =& get_instance();
		$lote = isset($_POST[$campo]) ? (int) $_POST[$campo] : 0;

		if ($CI->db->where('id', $lote)->where_in('finca_id', $fincas)->count_all_results('z_lote') == 0) {
			alerta_crud_error($crud, $lote ? 'El lote elegido no pertenece a sus haciendas.' : 'Falta elegir el lote.');
		}
	}
}
