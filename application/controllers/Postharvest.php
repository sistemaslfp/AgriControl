<?php if (!defined('BASEPATH'))
    exit('No direct script access allowed');

class Postharvest extends Public_controller
{

    public function __construct()
    {
        parent::__construct();

        $this->load->database();
        $this->load->helper('url');

        $this->load->library('grocery_CRUD');

        $this->load->model('fincas_model');

        $this->_init();

    }

    private function _init()
    {

    }

    public function index()
    {
        $crud = new grocery_CRUD();

        // Nunca con echo: saldria antes del <!DOCTYPE> y el navegador agranda la letra de la tabla.
        $this->load->css('assets/hacks.css');

        //$crud->set_theme('tablestrap4_datefilter');
        $crud->set_theme('tablestrap4_datefilter');
        $crud->set_table('vw_lfp_postharvest_rpt');
        $crud->set_primary_key('id');
        $crud->set_subject('Poscosecha');
        $crud->unset_jquery();
        $crud->unset_add();
        $crud->unset_edit();
        $crud->unset_delete();
        // $crud->unset_read();

        // $crud->set_relation('lot_number', 'z_postharvest_predrying', 'start_date');
        // $crud->set_relation('lot_number', 'z_postharvest_predrying', 'end_date');
        $crud->columns('numero_proceso', 'supervisor', 'fi_presecado', 'fecha_pesaje', 'peso', 'peso_mallas', 'peso_fruta_neto', 'dias_presecado', 'dias_fermentado', 'dias_secado_sol', 'dias_secado_maquina', 'fecha_pesaje_final', 'peso_final', 'rendimiento');
        $crud->display_as('numero_proceso', '#Proc.');
        $crud->display_as('fi_presecado', 'Inicio proceso');
        $crud->callback_column('fi_presecado', array($this, '_inicioProcesoColumna'));
        $crud->order_by('fi_presecado', 'desc');

        $this->_filtrarPorInicio($crud);

        $crud->callback_column('rendimiento', array($this, 'formatPercentage'));

        $this->_detalle($crud, acceso_puede('edita'));

        $output = $crud->render();
        $output->data = array('listadoFincas' => $this->fincas_model->getFincasCombobox());

        $this->load->view('Crud/date-range_filter', (array) $output);


    }

    public function Master()
    {
        $crud = new grocery_CRUD();

        // Nunca con echo: saldria antes del <!DOCTYPE> y el navegador agranda la letra de la tabla.
        $this->load->css('assets/hacks.css');

        //$crud->set_theme('tablestrap4_datefilter');
        $crud->set_theme('tablestrap4_datefilter');
        $crud->set_table('vw_lfp_postharvest_rpt');
        $crud->set_primary_key('id');
        $crud->set_subject('Poscosecha');
        $crud->unset_jquery();
        $crud->unset_add();
        $crud->unset_edit();
        $crud->unset_delete();
        // $crud->unset_read();

        // $crud->set_relation('lot_number', 'z_postharvest_predrying', 'start_date');
        // $crud->set_relation('lot_number', 'z_postharvest_predrying', 'end_date');
        $crud->order_by('fi_presecado', 'desc');

        // Sin los id internos ni las columnas que la vista trae siempre vacias (good_perc...).
        $columnas = $this->_columnasMaestro();
        $crud->columns(array_keys($columnas));
        foreach ($columnas as $campo => $titulo) {
            $crud->display_as($campo, $titulo);
        }
        $crud->callback_column('rendimiento', array($this, '_rendimientoColumna'));

        $this->_filtrarPorInicio($crud);
        $this->_detalle($crud);

        $output = $crud->render();
        $output->data = array('listadoFincas' => $this->fincas_model->getFincasCombobox());

        $this->load->view('Crud/date-range_filter', (array) $output);

    }

    // El proceso arranca con el presecado; si no se registro, con el pesaje (la app precarga
    // el inicio del presecado con esa misma fecha). pc_proceso no tiene finca: sale de sus cosechas.
    private function _filtrarPorInicio($crud)
    {
        $state = $crud->getState();

        if ($state == 'export') {
            $segmentos = $this->uri->segment_array();
            $valorDe = function ($clave) use ($segmentos) {
                $i = array_search($clave, $segmentos, true);
                return ($i !== false && isset($segmentos[$i + 1])) ? $segmentos[$i + 1] : null;
            };
            $desde = $valorDe('fechaDesde');
            $hasta = $valorDe('fechaHasta');
            $finca = $valorDe('finca');
        } else {
            if (!$this->input->get('fechaDesde') || !$this->input->get('fechaHasta')) {
                $_GET['fechaDesde'] = date('m/d/Y', strtotime('-' . FECHAS_MAX_MESES . ' months'));
                $_GET['fechaHasta'] = date('m/d/Y');
            }
            if (!isset($_GET['id_finca'])) {
                $_GET['id_finca'] = 0;
            }
            $desde = $this->input->get('fechaDesde');
            $hasta = $this->input->get('fechaHasta');
            $finca = $this->input->get('id_finca');
        }

        if (acceso_fincas() !== null) {
            // Una sola: se fija. Varias: el filtro del reporte vale si es de las suyas.
            if (acceso_finca() !== null) {
                $finca = acceso_finca();
            } elseif (!in_array((int) $finca, acceso_fincas(), true)) {
                $finca = 0;
            }
            acceso_crud($crud, 'vw_lfp_postharvest_rpt', 'EXISTS (SELECT 1 FROM pc_proceso_cosecha pcc'
                . ' JOIN lfp_cosecha c ON c.id = pcc.cosecha_id'
                . ' JOIN lfp_am a ON a.id = c.lfp_am_id'
                . ' WHERE pcc.pc_proceso_id = {t}.id AND a.finca_id = {f})');
        }

        $inicio = 'COALESCE(fi_presecado, fecha_pesaje)';

        if ($desde && strtotime($desde) !== false) {
            $crud->where($inicio . ' >= ' . $this->db->escape(date('Y-m-d', strtotime($desde))), null, false);
        }

        if ($hasta && strtotime($hasta) !== false) {
            $crud->where($inicio . ' < ' . $this->db->escape(date('Y-m-d', strtotime($hasta . ' +1 day'))), null, false);
        }

        if ((int) $finca > 0) {
            $crud->where('EXISTS (SELECT 1 FROM pc_proceso_cosecha pcc'
                . ' JOIN lfp_cosecha c ON c.id = pcc.cosecha_id'
                . ' JOIN lfp_am a ON a.id = c.lfp_am_id'
                . ' WHERE pcc.pc_proceso_id = vw_lfp_postharvest_rpt.id AND a.finca_id = ' . (int) $finca . ')', null, false);
        }
    }

    private function _columnasMaestro()
    {
        return array(
            'numero_proceso' => '#Proc.',
            'supervisor' => 'Supervisor',
            'fecha_pesaje' => 'Fecha pesaje inicial',
            'peso' => 'Peso lote (lb)',
            'peso_mallas' => 'Peso mallas (lb)',
            'peso_fruta_neto' => 'Peso neto fruta (lb)',
            'comentarios_pesaje' => 'Comentarios pesaje',
            'fi_presecado' => 'Inicio presecado',
            'ff_presecado' => 'Fin presecado',
            'dias_presecado' => 'Días presecado',
            'comentarios_presecado' => 'Comentarios presecado',
            'fi_fermentado' => 'Inicio fermentado',
            'ff_fermentado' => 'Fin fermentado',
            'dias_fermentado' => 'Días fermentado',
            'comentarios_fermentado' => 'Comentarios fermentado',
            'sample_date' => 'Fecha corte de grano',
            'good' => 'Granos buenos',
            'light' => 'Granos ligeros',
            'violet' => 'Granos violeta',
            'fi_secado_sol' => 'Inicio secado al sol',
            'ff_secado_sol' => 'Fin secado al sol',
            'dias_secado_sol' => 'Días secado al sol',
            'comentarios_secado_sol' => 'Comentarios secado al sol',
            'avg_sundrying_bean_moisture' => 'Humedad promedio sol (%)',
            'sample_bean_count' => 'Granos en muestra sol',
            'sundrying_bean_index_grams' => 'Índice de grano sol (g)',
            'sundrying_percent_empty_beans' => 'Granos vacíos sol (%)',
            'dias_secado_maquina' => 'Días secado a máquina',
            'machinedrying_avg_bean_moisture' => 'Humedad promedio máquina (%)',
            'machinedrying_sample_bean_count' => 'Granos en muestra máquina',
            'machinedrying_bean_index_grams' => 'Índice de grano máquina (g)',
            'machinedrying_percent_empty_beans' => 'Granos vacíos máquina (%)',
            'fecha_pesaje_final' => 'Fecha pesaje final',
            'peso_final' => 'Peso final (lb)',
            'rendimiento' => 'Rendimiento'
        );
    }

    public function _rendimientoColumna($value, $row)
    {
        return $value === null || $value === '' ? '' : $this->formatPercentage($value);
    }

    // Detalle de una partida ("Ver"): una fila por etapa o medicion, y solo las que
    // tienen dato. Cada fila se cuelga de una columna real de la vista porque
    // Grocery CRUD no admite campos inventados en "read".
    private function _detalle($crud, $editar = false)
    {
        if ($crud->getState() != 'read') {
            return;
        }

        $fila = $this->db->where('id', $crud->getStateInfo()->primary_key)->get('vw_lfp_postharvest_rpt')->row();

        if (!$fila) {
            return;
        }

        $detalle = $this->_filasDetalle($fila);
        if ($editar) {
            $detalle = $this->_conEditar($detalle, $fila);
        }
        $this->detalleValores = array();

        foreach ($detalle as $campo => $dato) {
            $crud->display_as($campo, $dato[0]);
            $crud->callback_read_field($campo, array($this, '_detalleValor'));
            $this->detalleValores[$campo] = $dato[1];
        }

        $crud->set_read_fields(array_keys($detalle));
    }

    // Boton Editar en cada etapa o medicion registrada. Los permisos y la hacienda
    // los vuelve a exigir cada pantalla de edicion.
    private function _conEditar($detalle, $f)
    {
        $pantallas = array(
            'dias_presecado' => array('Predrying', $f->id_presecado),
            'dias_fermentado' => array('Fermentation', $f->id_fermentado),
            'good' => array('FermentationQuality', $f->id_calidad_fermentado),
            'dias_secado_sol' => array('SunDrying', $f->id_secado_sol),
            'avg_sundrying_bean_moisture' => array('DryingQuality', $f->id_calidad_secadosol),
            'dias_secado_maquina' => array('MachineDrying', $f->id_secado_maquina),
            'machinedrying_avg_bean_moisture' => array('DryingQuality', $f->id_calidad_secadomaquina),
            'fecha_pesaje_final' => array('Results', $f->id_resultados)
        );

        foreach ($pantallas as $campo => $p) {
            if (isset($detalle[$campo]) && $p[1]) {
                $url = site_url('Postharvest/' . $p[0] . '/lot_number/' . (int) $f->id . '/edit/' . (int) $p[1]);
                $detalle[$campo][1] .= ' <a href="' . $url . '" class="btn btn-xs btn-info" style="margin-left: 10px"'
                    . ' aria-label="Editar ' . html_escape($detalle[$campo][0]) . '"><i class="fa fa-pencil"></i> Editar</a>';
            }
        }

        return $detalle;
    }

    private $detalleValores = array();

    public function _detalleValor($value, $primary_key, $field_info)
    {
        return $this->detalleValores[$field_info->name];
    }

    private function _filasDetalle($f)
    {
        $etapas = array();
        foreach ($this->db->where('pc_proceso_id', $f->id)->get('pc_etapa')->result() as $e) {
            $etapas[$e->etapa] = $e;
        }

        $fotos = array();
        foreach ($this->db->where('pc_proceso_id', $f->id)->order_by('orden')->get('pc_foto')->result() as $foto) {
            $fotos[$foto->etapa][] = $foto->archivo;
        }

        $proceso = $this->db->select('origen')->where('id', $f->id)->get('pc_proceso')->row();
        $migrado = $proceso && $proceso->origen == 'migracion';

        $filas = array(
            'numero_proceso' => array('Proceso N.º', html_escape($f->numero_proceso)),
            'supervisor' => array('Supervisor', html_escape($f->supervisor)),
            'fecha_pesaje' => array('Pesaje inicial', $this->_fechaHora($f->fecha_pesaje)),
            'peso' => array('Peso del lote', $this->_libras($f->peso)),
            'peso_mallas' => array('Peso de las mallas', $this->_libras($f->peso_mallas)),
            'peso_fruta_neto' => array('Peso neto de la fruta', $this->_libras($f->peso_fruta_neto)),
            'comentarios_pesaje' => array('Comentarios del pesaje', html_escape($f->comentarios_pesaje)),
            'dias_presecado' => array('Presecado', $this->_periodo($etapas, 'presecado')),
            'comentarios_presecado' => array('Comentarios del presecado', html_escape($f->comentarios_presecado)),
            'dias_fermentado' => array('Fermentado', $this->_periodo($etapas, 'fermentado')),
            'comentarios_fermentado' => array('Comentarios del fermentado', html_escape($f->comentarios_fermentado)),
            'good' => array('Corte de grano (fermentado)', $this->_corteDeGrano($f, $migrado)),
            'fermentation_picture1' => array('Fotos del fermentado', $this->_fotosDe($fotos, 'fermentado')),
            'dias_secado_sol' => array('Secado al sol', $this->_periodo($etapas, 'secado_sol')),
            'comentarios_secado_sol' => array('Comentarios del secado al sol', html_escape($f->comentarios_secado_sol)),
            'avg_sundrying_bean_moisture' => array('Calidad del secado al sol', $this->_calidadSecado(
                $f->sundrying_sample_date, $f->avg_sundrying_bean_moisture, $f->sample_bean_count,
                $f->sundrying_bean_index_grams, $f->sundrying_percent_empty_beans)),
            'sundrying_picture1' => array('Fotos del secado al sol', $this->_fotosDe($fotos, 'secado_sol')),
            'dias_secado_maquina' => array('Secado a máquina', $this->_periodo($etapas, 'secado_maq')),
            'machinedrying_avg_bean_moisture' => array('Calidad del secado a máquina', $this->_calidadSecado(
                $f->machinedrying_sample_date, $f->machinedrying_avg_bean_moisture, $f->machinedrying_sample_bean_count,
                $f->machinedrying_bean_index_grams, $f->machinedrying_percent_empty_beans)),
            'machinedrying_picture1' => array('Fotos del secado a máquina', $this->_fotosDe($fotos, 'secado_maq')),
            'fecha_pesaje_final' => array('Pesaje final', $this->_fechaHora($f->fecha_pesaje_final)),
            'peso_final' => array('Peso final', $this->_libras($f->peso_final)),
            'rendimiento' => array('Rendimiento', $f->rendimiento === null ? ''
                : number_format($f->rendimiento * 100, 2, ',', '.') . ' % (peso final / peso neto de la fruta)'),
            'comentarios_pesaje_final' => array('Comentarios del pesaje final', html_escape($f->comentarios_pesaje_final))
        );

        $filas = array_filter($filas, function ($fila) {
            return trim((string) $fila[1]) !== '';
        });

        // Se avisa lo que falta en una sola fila, en vez de dejar renglones vacios.
        $faltan = array();
        foreach (array('presecado' => 'Presecado', 'fermentado' => 'Fermentado', 'secado_sol' => 'Secado al sol',
            'secado_maq' => 'Secado a máquina', 'resultado' => 'Pesaje final') as $etapa => $nombre) {
            if (!isset($etapas[$etapa])) {
                $faltan[] = $nombre;
            }
        }
        if ($faltan) {
            $filas['id'] = array('Etapas sin registro', implode(', ', $faltan));
        }

        return $filas;
    }

    private function _fechaHora($fecha)
    {
        return $fecha ? date('d/m/Y H:i', strtotime($fecha)) : '';
    }

    private function _libras($peso)
    {
        return $peso === null || $peso === '' ? '' : number_format($peso, 2, ',', '.') . ' lb';
    }

    private function _periodo($etapas, $etapa)
    {
        if (!isset($etapas[$etapa])) {
            return '';
        }

        $inicio = $etapas[$etapa]->inicio;
        $fin = $etapas[$etapa]->fin;

        if (!$fin) {
            return 'Inicio: ' . $this->_fechaHora($inicio) . ' (sin fecha de fin)';
        }

        // Dias de calendario, igual que dias_* en la vista.
        $dias = (int) date_diff(date_create(substr($inicio, 0, 10)), date_create(substr($fin, 0, 10)))->format('%r%a');
        $duracion = $dias == 0 ? 'mismo día' : $dias . ($dias == 1 ? ' día' : ' días');

        return 'Inicio: ' . $this->_fechaHora($inicio) . ' &middot; Fin: ' . $this->_fechaHora($fin) . ' (' . $duracion . ')';
    }

    private function _corteDeGrano($f, $migrado)
    {
        if ($f->sample_date === null) {
            return '';
        }

        // La app anterior guardo en "violeta" el mismo numero que en "buena" en todas las muestras.
        $violeta = $migrado && $f->violet == $f->good ? 'por revisar (guardado igual que Buena: ' . (int) $f->violet . ')' : (int) $f->violet;

        return 'Buena: ' . (int) $f->good . ' &middot; Ligera: ' . (int) $f->light . ' &middot; Violeta: ' . $violeta
            . '<br>Muestra del ' . $this->_fechaHora($f->sample_date);
    }

    private function _calidadSecado($fecha, $humedad, $granos, $indice, $vacios)
    {
        if ($fecha === null) {
            return '';
        }

        $datos = array('Humedad promedio: ' . number_format($humedad, 2, ',', '.') . ' %');
        if ($granos !== null) {
            $datos[] = 'Granos en la muestra: ' . (int) $granos;
        }
        if ($indice !== null) {
            $datos[] = 'Índice de grano: ' . number_format($indice, 2, ',', '.') . ' g';
        }
        if ($vacios !== null) {
            $datos[] = 'Granos vacíos: ' . number_format($vacios, 2, ',', '.') . ' %';
        }

        return implode(' &middot; ', $datos) . '<br>Muestra del ' . date('d/m/Y', strtotime($fecha));
    }

    private function _fotosDe($fotos, $etapa)
    {
        if (!isset($fotos[$etapa])) {
            return '';
        }

        $enlaces = array();
        foreach ($fotos[$etapa] as $i => $archivo) {
            $enlaces[] = '<a href="' . html_escape(base_url('uploads/' . $archivo)) . '" target="_blank">Ver foto ' . ($i + 1) . '</a>';
        }

        return implode(' &middot; ', $enlaces);
    }

    public function _inicioProcesoColumna($value, $row)
    {
        $fecha = $value ? $value : $row->fecha_pesaje;
        return $fecha ? date('Y-m-d - H:i', strtotime($fecha)) : '';
    }

    public function Predrying()
    {
        $this->_editarEtapa('presecado', 'Presecado');
    }

    public function Fermentation()
    {
        $this->_editarEtapa('fermentado', 'Fermentado');
    }

    public function SunDrying()
    {
        $this->_editarEtapa('secado_sol', 'Secado Sol');
    }

    public function MachineDrying()
    {
        $this->_editarEtapa('secado_maq', 'Secado Máquina');
    }

    public function Results()
    {
        $group = $this->ion_auth->get_users_groups()->row()->id;

        if ($group == 3) {
            redirect('/', 'refresh');
        }

        $crud = $this->_crudEtapa('resultado', 'Resultado');

        $crud->columns('inicio', 'peso_final', 'comentario');

        // Grocery CRUD revienta en "read" con campos que no son columnas: solo se declaran al editar.
        if ($crud->getState() == 'read') {
            $crud->edit_fields('inicio', 'comentario');
        } else {
            $crud->edit_fields('inicio', 'peso_final', 'comentario', 'fin');
            $crud->field_type('fin', 'invisible');
        }

        $crud->display_as('inicio', 'Fecha pesaje');
        $crud->display_as('peso_final', 'Peso Final');
        $crud->display_as('comentario', 'Comentarios');

        $crud->required_fields('inicio');
        $crud->callback_edit_field('inicio', array($this, '_campoInicio'));
        $crud->callback_column('peso_final', array($this, '_pesoFinalColumna'));
        $crud->callback_edit_field('peso_final', array($this, '_pesoFinalCampo'));
        $crud->callback_read_field('peso_final', array($this, '_pesoFinalCampo'));
        $crud->callback_before_update(array($this, 'resultadoAntesDeActualizar'));
        alerta_validar($crud, array($this, '_resultadoMotivo'));

        $output = $crud->render();

        $this->load->view('Crud/farm-date_filter', (array) $output);
    }

    public function FermentationQuality()
    {

        $group = $this->ion_auth->get_users_groups()->row()->id;

        if ($group == 3) {
            redirect('/', 'refresh');
        }

        $crud = new grocery_CRUD();

        $crud->set_theme('tablestrap4_datefilter');
        $crud->set_table('pc_calidad_fermentacion');
        $this->_restringirProceso($crud, 'pc_calidad_fermentacion');
        $crud->set_subject('Calidad Fermentado');
        $crud->unset_jquery();
        $crud->unset_add();
        $crud->unset_delete();

        $crud->columns('pc_proceso_id', 'fecha_muestra', 'buena', 'ligera', 'violeta');
        $crud->edit_fields('pc_proceso_id', 'fecha_muestra', 'buena', 'ligera', 'violeta');
        if ($crud->getState() != 'read') {
            $crud->edit_fields('pc_proceso_id', 'fecha_muestra', 'buena', 'ligera', 'violeta', 'foto1');
        }
        $crud->required_fields('fecha_muestra');
        $crud->field_type('pc_proceso_id', 'readonly');
        $crud->set_relation('pc_proceso_id', 'pc_proceso', 'lot_code');

        $crud->display_as('pc_proceso_id', 'Partida')
            ->display_as('fecha_muestra', 'Fecha muestra')
            ->display_as('buena', 'Buena')
            ->display_as('ligera', 'Ligera')
            ->display_as('violeta', 'Violeta')
            ->display_as('foto1', 'Foto');

        $crud->callback_edit_field('foto1', array($this, 'fotoFermentado'));
        $crud->callback_read_field('foto1', array($this, 'fotoFermentado'));

        $output = $crud->render();

        $this->load->view('Crud/farm-date_filter', (array) $output);
    }

    public function DryingQuality()
    {

        $group = $this->ion_auth->get_users_groups()->row()->id;

        if ($group == 3) {
            redirect('/', 'refresh');
        }

        $crud = new grocery_CRUD();

        $crud->set_theme('tablestrap4_datefilter');
        $crud->set_table('pc_calidad_secado');
        $this->_restringirProceso($crud, 'pc_calidad_secado');
        $crud->set_subject('Calidad Secado');
        $crud->unset_add();
        $crud->unset_delete();

        $crud->columns('pc_proceso_id', 'etapa', 'fecha_muestra', 'humedad_promedio', 'granos_muestra', 'indice_grano_g', 'granos_vacios_pct');
        $crud->edit_fields('pc_proceso_id', 'etapa', 'fecha_muestra', 'humedad_1', 'humedad_2', 'humedad_3', 'humedad_promedio', 'granos_muestra', 'indice_grano_g', 'granos_vacios_pct');
        if ($crud->getState() != 'read') {
            $crud->edit_fields('pc_proceso_id', 'etapa', 'fecha_muestra', 'humedad_1', 'humedad_2', 'humedad_3', 'humedad_promedio', 'granos_muestra', 'indice_grano_g', 'granos_vacios_pct', 'foto1', 'foto2', 'foto3');
        }
        $crud->required_fields('fecha_muestra', 'humedad_1', 'humedad_2', 'humedad_3');
        $crud->field_type('pc_proceso_id', 'readonly');
        $crud->field_type('etapa', 'readonly');
        $crud->field_type('humedad_promedio', 'readonly');
        $crud->set_relation('pc_proceso_id', 'pc_proceso', 'lot_code');

        $crud->display_as('pc_proceso_id', 'Partida')
            ->display_as('etapa', 'Etapa')
            ->display_as('fecha_muestra', 'Fecha muestra')
            ->display_as('humedad_1', 'Humedad 1')
            ->display_as('humedad_2', 'Humedad 2')
            ->display_as('humedad_3', 'Humedad 3')
            ->display_as('humedad_promedio', 'Humedad promedio')
            ->display_as('granos_muestra', 'Granos muestra')
            ->display_as('indice_grano_g', 'Índice grano (g)')
            ->display_as('granos_vacios_pct', '% granos vacíos')
            ->display_as('foto1', 'Foto 1')
            ->display_as('foto2', 'Foto 2')
            ->display_as('foto3', 'Foto 3');

        foreach (array(1, 2, 3) as $orden) {
            $crud->callback_edit_field('foto' . $orden, array($this, 'fotoSecado' . $orden));
            $crud->callback_read_field('foto' . $orden, array($this, 'fotoSecado' . $orden));
        }

        $output = $crud->render();

        $this->load->view('Crud/farm-date_filter', (array) $output);
    }

    // pc_proceso no tiene finca: la hereda de las cosechas que agrupa.
    private function _restringirProceso($crud, $tabla)
    {
        acceso_crud($crud, $tabla, 'EXISTS (SELECT 1 FROM pc_proceso_cosecha pcc'
            . ' JOIN lfp_cosecha c ON c.id = pcc.cosecha_id'
            . ' JOIN lfp_am a ON a.id = c.lfp_am_id'
            . ' WHERE pcc.pc_proceso_id = {t}.pc_proceso_id AND a.finca_id = {f})');
    }

    private function _crudEtapa($etapa, $titulo)
    {
        $crud = new grocery_CRUD();

        $crud->set_theme('tablestrap4_datefilter');
        $crud->set_table('pc_etapa');
        $crud->set_subject($titulo);
        $crud->unset_jquery();
        $crud->unset_add();
        $crud->unset_delete();
        $crud->where('etapa', $etapa);
        $this->_restringirProceso($crud, 'pc_etapa');

        return $crud;
    }

    private function _editarEtapa($etapa, $titulo)
    {
        $group = $this->ion_auth->get_users_groups()->row()->id;

        if ($group == 3) {
            redirect('/', 'refresh');
        }

        $crud = $this->_crudEtapa($etapa, $titulo);

        $crud->columns('inicio', 'fin', 'comentario');
        $crud->edit_fields('inicio', 'fin', 'comentario');
        $crud->required_fields('inicio', 'fin');

        $crud->display_as('inicio', 'Fecha de inicio');
        $crud->display_as('fin', 'Fecha de fin');
        $crud->display_as('comentario', 'Comentarios');

        $crud->callback_edit_field('inicio', array($this, '_campoInicio'));
        $crud->callback_edit_field('fin', array($this, '_campoFin'));
        $crud->callback_before_update(array($this, 'etapaAntesDeActualizar'));
        alerta_validar($crud, array($this, '_etapaMotivo'));

        $output = $crud->render();

        $this->load->view('Crud/farm-date_filter', (array) $output);
    }

    public function _campoInicio($value, $primary_key = null)
    {
        return $this->_inputFecha('inicio', $value);
    }

    public function _campoFin($value, $primary_key = null)
    {
        return $this->_inputFecha('fin', $value);
    }

    private function _inputFecha($nombre, $value)
    {
        $valor = $value ? date('Y-m-d\TH:i', strtotime($value)) : '';
        return '<input type="datetime-local" name="' . $nombre . '" value="' . $valor . '" required />';
    }

    // Misma regla que V4.php para una etapa: inicio y fin obligatorios, y fin no antes que inicio.
    public function _etapaMotivo($post_array, $primary_key = null)
    {
        $inicio = $this->_fechaDe($post_array, 'inicio');
        $fin = $this->_fechaDe($post_array, 'fin');

        if ($inicio === false) {
            return 'Falta la fecha de inicio.';
        }
        if ($fin === false) {
            return 'Falta la fecha de fin.';
        }
        if ($fin < $inicio) {
            return 'La fecha de fin es anterior a la de inicio.';
        }

        return null;
    }

    public function _resultadoMotivo($post_array, $primary_key = null)
    {
        $peso = isset($post_array['peso_final']) ? trim((string) $post_array['peso_final']) : '';

        if ($this->_fechaDe($post_array, 'inicio') === false) {
            return 'Falta la fecha de pesaje.';
        }
        if ($peso !== '' && !is_numeric($peso)) {
            return 'El peso final debe ser un numero, por ejemplo 1250.5.';
        }

        return null;
    }

    private function _fechaDe($post_array, $campo)
    {
        $valor = isset($post_array[$campo]) ? trim((string) $post_array[$campo]) : '';

        return $valor === '' ? false : strtotime(str_replace('T', ' ', $valor));
    }

    public function etapaAntesDeActualizar($post_array, $primary_key)
    {
        if ($this->_etapaMotivo($post_array) !== null) {
            return false;
        }

        $inicio = $this->_fechaDe($post_array, 'inicio');
        $fin = $this->_fechaDe($post_array, 'fin');

        $post_array['inicio'] = date('Y-m-d H:i:s', $inicio);
        $post_array['fin'] = date('Y-m-d H:i:s', $fin);

        return $post_array;
    }

    public function resultadoAntesDeActualizar($post_array, $primary_key)
    {
        if ($this->_resultadoMotivo($post_array) !== null) {
            return false;
        }

        $inicio = $this->_fechaDe($post_array, 'inicio');
        $peso = isset($post_array['peso_final']) ? trim((string) $post_array['peso_final']) : '';

        $etapa = $this->db->select('pc_proceso_id')->where('id', $primary_key)->where('etapa', 'resultado')->get('pc_etapa')->row();

        if (!$etapa) {
            return false;
        }

        // El peso final vive en pc_proceso, no en la etapa.
        $this->db->where('id', $etapa->pc_proceso_id)->update('pc_proceso', array('peso_final' => $peso === '' ? null : $peso));

        $post_array['inicio'] = date('Y-m-d H:i:s', $inicio);
        $post_array['fin'] = $post_array['inicio'];
        unset($post_array['peso_final']);

        return $post_array;
    }

    public function _pesoFinalColumna($value, $row)
    {
        return $this->_pesoFinal($row->id);
    }

    public function _pesoFinalCampo($value, $primary_key = null)
    {
        return '<input type="number" step="0.001" name="peso_final" value="' . $this->_pesoFinal($primary_key) . '" />';
    }

    private function _pesoFinal($etapaId)
    {
        $fila = $this->db->select('p.peso_final')
            ->from('pc_etapa e')
            ->join('pc_proceso p', 'p.id = e.pc_proceso_id')
            ->where('e.id', $etapaId)
            ->get()->row();

        return $fila ? $fila->peso_final : '';
    }

    public function fotoFermentado($value, $primary_key = null)
    {
        return $this->_enlaceFoto('pc_calidad_fermentacion', $primary_key, 'fermentado', 1);
    }

    public function fotoSecado1($value, $primary_key = null)
    {
        return $this->_enlaceFoto('pc_calidad_secado', $primary_key, null, 1);
    }

    public function fotoSecado2($value, $primary_key = null)
    {
        return $this->_enlaceFoto('pc_calidad_secado', $primary_key, null, 2);
    }

    public function fotoSecado3($value, $primary_key = null)
    {
        return $this->_enlaceFoto('pc_calidad_secado', $primary_key, null, 3);
    }

    private function _enlaceFoto($tabla, $primary_key, $etapa, $orden)
    {
        $calidad = $this->db->where('id', $primary_key)->get($tabla)->row();

        if (!$calidad) {
            return 'Sin Imagen';
        }

        $foto = $this->db->select('archivo')
            ->where('pc_proceso_id', $calidad->pc_proceso_id)
            ->where('etapa', $etapa !== null ? $etapa : $calidad->etapa)
            ->where('orden', $orden)
            ->get('pc_foto')->row();

        if ($foto) {
            return '<a href="' . base_url("uploads/" . $foto->archivo) . '" target="_blank">Ver Imagen</a>';
        }

        return 'Sin Imagen';
    }

    function formatPercentage($number)
    {
        return number_format($number * 100, 2) . '%';
    }

}
