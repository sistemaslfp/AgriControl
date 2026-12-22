<?php if ( ! defined('BASEPATH')) exit('No direct script access allowed');

class Inicio extends Public_controller {

	function __construct()
	{
		parent::__construct();
		$this->load->library('ion_auth');
		$this->load->library('user_agent');

		if (!$this->ion_auth->logged_in())
		{
		  redirect('auth/login');
		}

		$this->load->helper('url');

		$this->_init();
	}

	private function _init()
	{

	}

	public function index()
	{
		// $this->load->view('Blog/home');
		// En el telefono se entra a la pantalla de inicio movil (menu en tarjetas).
		// Antes iba directo a Personal y la plantilla movil no tenia menu: quedaba fijo ahi.
		if ($this->agent->is_mobile()) {
		    redirect('Inicio/movil');
		} else {
		    redirect('PM/reportePagos');
		}
		

	}

	// Inicio de la interfaz movil. En escritorio no aporta nada: va al reporte de pago.
	public function movil()
	{
		if (!$this->agent->is_mobile()) {
		    redirect('PM/reportePagos');
		}
		$this->load->view('pages/movil/inicio');
	}

	public function logout()
	{
		$logout = $this->ion_auth->logout();
		$this->session->set_flashdata('message', $this->ion_auth->messages());
		redirect('auth/login', 'refresh');
	}
	
	
    
}