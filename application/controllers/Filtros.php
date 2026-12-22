<?php defined('BASEPATH') OR exit('No direct script access allowed');

/*
 * Opciones de los filtros de un listado (helpers/filtros_helper.php) cuando se
 * cambian las fechas o la hacienda sin haber presionado Filtrar. Solo lectura.
 */
class Filtros extends Public_Controller
{
	// /Filtros/opciones/pagos?fechaDesde=...&fechaHasta=...&id_finca=...
	public function opciones($pantalla = '')
	{
		$this->load->database();
		$this->output->unset_template();
		$this->output->set_content_type('application/json');

		// PM es de quienes editan, igual que PM/listarPM.
		if (filtros_pantalla($pantalla) === null || ($pantalla == 'pm' && !acceso_puede('edita'))) {
			$this->output->set_status_header(404)->set_output('{}');
			return;
		}

		$datos = filtros_datos($pantalla);
		$this->output->set_output(json_encode($datos['filtros']));
	}
}
