<?php

class Fincas_model  extends CI_Model  {

    function __construct()
    {
        parent::__construct();
        $this->load->database();
    }

    function db_table_exists($table_name = null)
    {
    	return $this->db->table_exists($table_name);
    }

    public function get_all(){
        $this->db->select('id, nombre, ha');
        $result = $this->db->get('z_finca');
        $fincas = $result->result_array();
        return $fincas;
    }
    
    // Una sola hacienda: el combo trae solo esa y las vistas ocultan el selector.
    function getFincasCombobox()
    {
        $this->load->helper('acceso');
        $propias = acceso_fincas();

        if ($propias !== null) {
            $this->db->where_in('id', $propias);
        }

        $query = $this->db->get('z_finca');
        $result = $query->result();

        // 0 = todas: para el global son todas; con varias haciendas, las suyas
        // (el CRUD y los modelos ya filtran por acceso_fincas()).
        $unica = $propias !== null && count($propias) == 1;
        $finca_id = $unica ? array() : array('0');
        $finca_nombre = $unica ? array() : array($propias === null ? '-TODAS LAS FINCAS-' : '-TODAS MIS HACIENDAS-');
        
        for ($i = 0; $i < count($result); $i++)
        {
            array_push($finca_id, $result[$i]->id);
            array_push($finca_nombre, $result[$i]->nombre);
        }
        return array_combine($finca_id, $finca_nombre);
    }    

    function existsRecord($key)
    {
        $this->db->where('id',$key);
        $query = $this->db->get('z_finca');
        
        if ($query->num_rows() > 0){
            return true;
        }
        else{
            return false;
        }
    }    
 
}