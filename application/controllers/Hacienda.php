<?php defined('BASEPATH') OR exit('No direct script access allowed');

/*
 * Selector de hacienda de la barra superior, para quien tiene mas de una
 * (acceso_helper.php). Solo guarda la eleccion en sesion y vuelve a la
 * pantalla de donde vino; el filtro lo aplica acceso_fincas() en cada CRUD.
 */
class Hacienda extends Public_Controller
{
	// /Hacienda/elegir/2 o /Hacienda/elegir/todas
	public function elegir($id = 'todas')
	{
		$acceso = acceso_usuario();

		if ($acceso['elige_finca']) {
			if ($id === 'todas') {
				$this->session->unset_userdata('finca_activa');
			} elseif (isset($acceso['opciones_finca'][(int) $id])) {
				$this->session->set_userdata('finca_activa', (int) $id);
			}
		}

		// Vuelve a la misma pantalla, pero solo si es de este sitio. Un registro
		// abierto en edicion puede quedar fuera del filtro nuevo: se vuelve al
		// listado para no caer en "es de otra hacienda".
		$volver = (string) $this->input->server('HTTP_REFERER');
		if (strpos($volver, base_url()) !== 0) {
			$volver = base_url();
		}
		$volver = preg_replace('#/(edit|read|clone)/[^/?]+#', '', $volver);

		redirect($volver);
	}
}
