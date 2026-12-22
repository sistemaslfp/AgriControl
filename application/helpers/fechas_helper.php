<?php defined('BASEPATH') OR exit('No direct script access allowed');

/*
 * Rango maximo de fechas de los listados y reportes. Un rango de anios trae
 * decenas de miles de filas y PHP se queda sin memoria a mitad de la pagina.
 *
 * El limite es del RANGO, no de la antiguedad: se puede consultar 2021, pero de
 * a FECHAS_MAX_MESES meses. El calendario (Crud/_limite_fechas.php) no deja
 * elegir mas; esto lo garantiza cuando el rango llega escrito en la URL.
 */

if (!defined('FECHAS_MAX_MESES')) {
	define('FECHAS_MAX_MESES', 6);
}

if (!function_exists('fechas_tope')) {
	// Ultimo dia permitido desde $desde (Y-m-d). '31-ago + 6 months' de PHP da
	// 3-mar; aqui se recorta al fin de febrero, igual que moment.js.
	function fechas_tope($desde)
	{
		$inicio = new DateTime($desde);
		$dia = (int) $inicio->format('j');
		$inicio->modify('first day of this month')->modify('+' . FECHAS_MAX_MESES . ' months');
		$inicio->modify('+' . (min($dia, (int) $inicio->format('t')) - 1) . ' days');
		return $inicio->format('Y-m-d');
	}
}

if (!function_exists('fechas_rango')) {
	// Vacia o invalida vale hoy, igual que lo que muestra el formulario.
	// Devuelve array(desde, hasta, recortado) en Y-m-d. Se respeta "desde".
	function fechas_rango($desde, $hasta)
	{
		$ts = is_string($desde) ? strtotime($desde) : false;
		$desde = $ts === false ? date('Y-m-d') : date('Y-m-d', $ts);
		$ts = is_string($hasta) ? strtotime($hasta) : false;
		$hasta = $ts === false ? date('Y-m-d') : date('Y-m-d', $ts);

		$tope = fechas_tope($desde);
		return $hasta > $tope ? array($desde, $tope, true) : array($desde, $hasta, false);
	}
}

// Recorta fechaDesde/fechaHasta antes de que el controlador las lea, tanto en
// la consulta (?fechaDesde=) como en Exportar/Imprimir (/export/fechaDesde/...).
if (!function_exists('fechas_limitar_parametros')) {
	function fechas_limitar_parametros()
	{
		$CI =& get_instance();
		$pantalla = strtolower($CI->router->class . '/' . $CI->router->method);
		$con_rango = array('am/index', 'cosechacacao/index', 'cosechacacao/resumen', 'riego/index',
			'pm/listarpm', 'pm/reportepagos', 'postharvest/index', 'postharvest/master');

		// AM filtra por un solo dia: ahi fechaDesde viene sola y no es un rango.
		$pedidas = isset($_GET['fechaDesde']) || isset($_GET['fechaHasta']);
		if ($pedidas && $pantalla !== 'am/index' && in_array($pantalla, $con_rango, true)) {
			list($desde, $hasta, $recortado) = fechas_rango(
				isset($_GET['fechaDesde']) ? $_GET['fechaDesde'] : null,
				isset($_GET['fechaHasta']) ? $_GET['fechaHasta'] : null
			);
			if ($recortado) {
				$_GET['fechaDesde'] = date('m/d/Y', strtotime($desde));
				$_GET['fechaHasta'] = date('m/d/Y', strtotime($hasta));
				fechas_recortadas(true);
			}
		}

		if (!in_array($pantalla, $con_rango, true) || !in_array($CI->uri->segment(3), array('export'), true)) {
			return;
		}

		// Las pantallas leen posiciones fijas (4 a 7). Sin fechas, varias
		// exportaban todo el historico: ahora valen hoy.
		$seg = $CI->uri->segments;
		$desde = isset($seg[4], $seg[5]) && $seg[4] === 'fechaDesde' ? $seg[5] : null;
		$hasta = isset($seg[6], $seg[7]) && $seg[6] === 'fechaHasta' ? $seg[7] : null;
		list($desde, $hasta) = fechas_rango($desde, $hasta);
		$CI->uri->segments[4] = 'fechaDesde';
		$CI->uri->segments[5] = $desde;
		$CI->uri->segments[6] = 'fechaHasta';
		$CI->uri->segments[7] = $hasta;
	}
}

if (!function_exists('fechas_recortadas')) {
	function fechas_recortadas($marcar = null)
	{
		static $recortadas = false;
		if ($marcar !== null) {
			$recortadas = $marcar;
		}
		return $recortadas;
	}
}
