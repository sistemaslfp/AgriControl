<?php if ( ! defined('BASEPATH')) exit('No direct script access allowed');

class Personal extends Public_controller {

	public function __construct()
	{
		parent::__construct();

		$this->load->library('ion_auth');
		$this->load->library('user_agent');

		if (!$this->ion_auth->logged_in())
		{
		  redirect('auth/login');
		}

		$this->load->database();
		$this->load->helper('url');

		$this->load->library('grocery_CRUD');



		$this->_init();
		
	}
	
	private function _init()
	{

	}

	public function index() 
	{
		try{
			$crud = new grocery_CRUD();

			$crud->set_theme('tablestrap4');
			$crud->set_table('z_personal');
			$crud->set_subject('Personal');
			$crud->unset_read();
			$crud->unset_jquery();
			$crud->unset_clone();

			$group = $this->ion_auth->get_users_groups()->row()->id;

			if ($group != 1 ) {
				$crud->unset_delete();
			}

			acceso_exigir('maestras');

			$crud->order_by('nombre');
			
			if ($this->agent->is_mobile()) {
			    $crud->set_theme('bootstrap-v4');
			    $crud->columns('nombre');
			    $crud->unset_export();
			    $crud->unset_print();
			    $crud->unset_delete();
			}
			//$crud->required_fields('po_name', 'po_date');
			//$crud->columns('po','po_name','po_date','po_status','id_cliente');
			//$crud->display_as('po_name', 'Nombre Proyecto');
			
			$crud->display_as('nombre', 'Nombre')
			->display_as('cedula', 'Cédula')
			->display_as('rol', 'Rol')
			->display_as('estado', 'Estado')
			->display_as('rol_app', 'Rol APP')
			->display_as('id_finca', 'Finca Asignada')
			->display_as('eregistro', 'Situación');

			// $crud->where('id', 258);

			$crud->set_relation('estado', 'z_personal_estado', 'descripcion_estado');

			$crud->set_relation('rol', 'z_personal_roles', 'rol_descripcion');
			$crud->set_relation('id_finca', 'z_finca', 'nombre');
			acceso_crud_finca($crud, 'z_personal', 'id_finca');

			$crud->field_type('rol_app','dropdown',
			array('1' => 'Operario', '2' => 'Supervisor','0' => 'No aparece en app móvil'));

			$crud->field_type('eregistro','dropdown',
			array('A' => 'Activo', 'I' => 'Inactivo', 'V' => 'Temporalmente inactivo (vacaciones)'));

			$crud->callback_before_insert(array($this,'ino_to_upper'));
			$crud->callback_before_update(array($this,'_normalizarAntesDeActualizar'));

			// Una cedula por finca (Kevin, 2026-10-14): la misma persona puede estar
			// en otra finca, nunca dos veces en la misma.
			alerta_validar($crud, array($this, '_cedulaDuplicada'));

			$output = $crud->render();
			if ($this->agent->is_mobile()) {
                $output->css_files[] = base_url().'assets/themes/admin/hacks/custom.css';
			}
			
			$this->load->view('Crud/default',(array)$output);

		}catch(Exception $e){
			show_error($e->getMessage().' --- '.$e->getTraceAsString());
		}		
	}

	public function roles() {
		try{
			$crud = new grocery_CRUD();

			$group = $this->ion_auth->get_users_groups()->row()->id;
			
			if ($group != 1 ) {
				$crud->unset_delete();
			}

			// Catalogo compartido: lo configura tambien el admin de hacienda (Kevin, 2026-10-13).
			acceso_exigir('maestras');

			$crud->set_theme('tablestrap4');
			$crud->set_table('z_personal_roles');
			$crud->set_subject('Roles');
			$crud->unset_read();
			$crud->unset_clone();
			$crud->unset_jquery();

			$crud->display_as('rol_descripcion', 'Descripción');

			$output = $crud->render();

			
			$this->load->view('Crud/default',(array)$output);

		}catch(Exception $e){
			show_error($e->getMessage().' --- '.$e->getTraceAsString());
		}		
	}

	public function estado() {
		try{
			$crud = new grocery_CRUD();

			$group = $this->ion_auth->get_users_groups()->row()->id;
			
			if ($group != 1 ) {
				$crud->unset_delete();
			}

			// Catalogo compartido: lo configura tambien el admin de hacienda (Kevin, 2026-10-13).
			acceso_exigir('maestras');

			$crud->set_theme('tablestrap4');
			$crud->set_table('z_personal_estado');
			$crud->set_subject('Estado');
			$crud->unset_read();
			$crud->unset_clone();
			$crud->unset_jquery();

			$crud->display_as('descripcion_estado', 'Descripción');

			$output = $crud->render();

			
			$this->load->view('Crud/default',(array)$output);

		}catch(Exception $e){
			show_error($e->getMessage().' --- '.$e->getTraceAsString());
		}		
	}

	public function getAllStatuses(){
		
	}

	public function ino_to_upper($post_array) 
	{
		$post_array['nombre'] = strtoupper($post_array['nombre']);
		$post_array['cedula'] = $this->_soloDigitos(isset($post_array['cedula']) ? $post_array['cedula'] : '');
 
		return $post_array;
	}

	public function _normalizarAntesDeActualizar($post_array, $primary_key)
	{
		if (isset($post_array['cedula'])) {
			$post_array['cedula'] = $this->_soloDigitos($post_array['cedula']);
		}
		return $post_array;
	}

	/*
	 * Devuelve el motivo de rechazo o null. Corre en insert_validation y
	 * update_validation (alerta_validar), antes de guardar.
	 *
	 * La comparacion usa una clave normalizada: solo digitos y, si quedan 9, un
	 * 0 adelante. Hay cedulas guardadas sin el 0 inicial (929720894) y con
	 * guion: comparar el texto tal cual las dejaba pasar como distintas.
	 *
	 * Al editar solo se valida si cambia la cedula o la finca: hay duplicados
	 * historicos y bloquearlos impediria hasta desactivar uno de ellos.
	 */
	public function _cedulaDuplicada($post, $primary_key)
	{
		$cruda = isset($post['cedula']) ? trim((string) $post['cedula']) : '';
		if (preg_match('/[A-Za-z]/', $cruda)) {
			return 'La cédula solo admite números.';
		}
		$cedula = $this->_soloDigitos($cruda);
		$finca = isset($post['id_finca']) ? (int) $post['id_finca'] : 0;

		if ($cedula === '') {
			return $primary_key === null ? 'La cédula es obligatoria.' : null;
		}
		if (!preg_match('/^\d{8,13}$/', $cedula)) {
			return 'La cédula debe tener entre 8 y 13 dígitos.';
		}

		$clave = $this->_claveCedula($cedula);
		$sqlClave = "CASE WHEN LENGTH(REGEXP_REPLACE(p.cedula, '[^0-9]', '')) = 9"
			. " THEN CONCAT('0', REGEXP_REPLACE(p.cedula, '[^0-9]', ''))"
			. " ELSE REGEXP_REPLACE(p.cedula, '[^0-9]', '') END";

		if ($primary_key !== null) {
			$actual = $this->db->select('cedula, id_finca')->where('id', (int) $primary_key)->get('z_personal')->row();
			if ($actual && (int) $actual->id_finca === $finca
				&& $this->_claveCedula($this->_soloDigitos((string) $actual->cedula)) === $clave) {
				return null;
			}
		}

		$this->db->select('p.id, p.nombre, p.cedula, p.eregistro, f.nombre AS finca', false)
			->from('z_personal p')
			->join('z_finca f', 'f.id = p.id_finca', 'left')
			->where('p.id_finca', $finca)
			->where($sqlClave . ' = ' . $this->db->escape($clave), null, false);
		if ($primary_key !== null) {
			$this->db->where('p.id <>', (int) $primary_key);
		}
		$existentes = $this->db->order_by('p.id')->get()->result();

		if (!$existentes) {
			return null;
		}

		// Sin el codigo interno (Kevin, 2026-10-14). Finca y nombre en mayusculas y
		// negrita; la cedula guardada solo si difiere de la escrita (ej. sin el 0).
		$situacion = array('A' => 'Activo', 'I' => 'Inactivo', 'V' => 'Temporalmente inactivo (vacaciones)');
		$partes = array();
		foreach ($existentes as $e) {
			$texto = '<b>' . $this->_html($this->_mayusculas(trim($e->nombre))) . '</b> — '
				. (isset($situacion[$e->eregistro]) ? $situacion[$e->eregistro] : 'Sin situación');
			if ($this->_soloDigitos($e->cedula) !== $cedula) {
				$texto .= ' (guardada como ' . $this->_html($e->cedula) . ')';
			}
			$partes[] = $texto;
		}
		$finca_nombre = $existentes[0]->finca ? $existentes[0]->finca : 'esta finca';

		return array('html' => 'Esta persona ya está registrada en <b>'
			. $this->_html($this->_mayusculas($finca_nombre)) . '</b>: ' . implode('; ', $partes)
			. '<br>Si está inactivo, búsquelo y cámbielo a Activo en lugar de crearlo de nuevo.');
	}

	private function _html($texto)
	{
		return htmlspecialchars((string) $texto, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
	}

	// Hay nombres viejos con bytes que no son UTF-8 valido: ahi mb_ los romperia.
	private function _mayusculas($texto)
	{
		return mb_check_encoding($texto, 'UTF-8') ? mb_strtoupper($texto, 'UTF-8') : strtoupper($texto);
	}

	private function _soloDigitos($cedula)
	{
		return preg_replace('/[^0-9]/', '', (string) $cedula);
	}

	// Clave de comparacion: la cedula ecuatoriana tiene 10 digitos; con 9 se perdio el 0.
	private function _claveCedula($digitos)
	{
		return strlen($digitos) === 9 ? '0' . $digitos : $digitos;
	}

}