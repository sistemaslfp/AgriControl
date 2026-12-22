<?php
/*
 * Plantilla movil. La elige Public_Controller (y Auth) cuando el user-agent es
 * de telefono. El escritorio usa themes/admin/index.php y no depende de esto.
 * Menu: helpers/movil_helper.php. Estilos y comportamiento: assets/themes/admin/mobile/.
 */
$CI =& get_instance();
$CI->load->helper('movil');
$acc = isset($data_template['acceso']) ? $data_template['acceso'] : acceso_usuario();
$usuario = isset($data_template['username']) ? $data_template['username'] : '';
$secciones = movil_menu($acc);
$pantalla = movil_pantalla_actual($secciones);
$uri = strtolower(trim($CI->uri->uri_string(), '/'));
$es_inicio = ($uri === '' || $uri === 'inicio' || $uri === 'inicio/movil');
$titulo_barra = $es_inicio ? 'LIFPRODECSA' : ($pantalla ? $pantalla[1] : (!empty($title) ? $title : 'LIFPRODECSA'));
$primer = strtolower((string) $CI->uri->segment(1));
$tab_activa = 'mas';
foreach (movil_tabs() as $t) {
  if ($es_inicio ? $t['id'] === 'inicio' : in_array($primer, $t['prefijos'], true)) { $tab_activa = $t['id']; break; }
}
$h = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); };
$v = function ($archivo) { return base_url('assets/themes/admin/mobile/' . $archivo) . '?v=' . @filemtime(FCPATH . 'assets/themes/admin/mobile/' . $archivo); };
?>
<!DOCTYPE html>
<html lang="es">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#1e5b3a">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <title><?= $h($titulo_barra) ?></title>
  <?php
  if (!empty($meta)) foreach ($meta as $name => $content) { ?>
    <meta name="<?php echo $name; ?>" content="<?php echo $content; ?>" />
  <?php }
  foreach ($css as $file) { ?>
    <link rel="stylesheet" href="<?php echo $file; ?>" type="text/css" />
  <?php }
  foreach ($js as $file) { ?>
    <script src="<?php echo $file; ?>"></script>
  <?php } ?>
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/font-awesome/css/font-awesome.min.css" rel="stylesheet">
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap-daterangepicker/daterangepicker.css" rel="stylesheet">
  <link href="<?= $v('movil.css') ?>" rel="stylesheet">
  <script>
    if (window.jQuery) { jQuery(function ($) { $('.ui-pnotify-text').remove(); }); }
    // Igual que en escritorio: Grocery CRUD no avisa cuando el servidor responde
    // una pagina de error en vez de JSON.
    window.addEventListener('load', function () {
      if (!window.jQuery) { return; }
      jQuery(document).ajaxError(function (evento, xhr, ajustes) {
        if (!/\/(insert|insert_validation|update_validation|delete|delete_multiple)(\/|\?|$)/.test(ajustes.url || '')) { return; }
        var texto = 'El servidor no pudo completar la accion (codigo ' + xhr.status + '). ' +
          'Revise si el cambio se guardo antes de repetirlo; si vuelve a pasar, avise al administrador.';
        if (window.PNotify) { PNotify.removeAll(); new PNotify({ title: '¡Algo ha salido mal!', text: texto, type: 'error' }); }
        else { alert(texto); }
      });
    });
  </script>
  <link rel="icon" href="<?php echo base_url(); ?>assets/themes/admin/favicon.ico" type="image/x-icon">
</head>
<body class="m-app<?= $es_inicio ? ' m-es-inicio' : '' ?>">

  <header class="m-topbar">
    <?php if ($es_inicio) { ?>
      <span class="m-topbar__logo" aria-hidden="true"><i class="fa fa-leaf"></i></span>
    <?php } else { ?>
      <button type="button" class="m-icon-btn" data-m-back aria-label="Volver"><i class="fa fa-chevron-left"></i></button>
    <?php } ?>
    <div class="m-topbar__title">
      <strong><?= $h($titulo_barra) ?></strong>
      <span><?= $h($acc['etiqueta_finca']) ?></span>
    </div>
    <?php if (!empty($acc['elige_finca'])) { ?>
      <button type="button" class="m-icon-btn" data-m-open="m-sheet-finca" aria-label="Cambiar hacienda"><i class="fa fa-map-marker"></i></button>
    <?php } ?>
    <button type="button" class="m-icon-btn" data-m-open="m-sheet-cuenta" aria-label="Cuenta"><i class="fa fa-user"></i></button>
  </header>

  <?php $menu = menu_estado($acc); ?>
  <main class="m-content right_col<?= $menu['volver'] ? ' es-detalle' : '' ?>" role="main">
    <?php if ($CI->session->flashdata('alerta_error')) { ?>
      <div class="alerta-web"><?= $h($CI->session->flashdata('alerta_error')) ?></div>
    <?php } ?>
    <?php if ($CI->session->flashdata('alerta_exito')) { ?>
      <div class="alerta-web exito"><?= $h($CI->session->flashdata('alerta_exito')) ?></div>
    <?php } ?>
    <?php echo $output; ?>
  </main>

  <nav class="m-tabbar" aria-label="Navegación principal">
    <?php foreach (movil_tabs() as $t) { ?>
      <a href="<?= site_url($t['ruta']) ?>" class="m-tab<?= $tab_activa === $t['id'] ? ' is-active' : '' ?>"<?= $tab_activa === $t['id'] ? ' aria-current="page"' : '' ?>>
        <i class="fa <?= $t['icono'] ?>"></i><span><?= $h($t['texto']) ?></span>
      </a>
    <?php } ?>
    <button type="button" class="m-tab<?= $tab_activa === 'mas' ? ' is-active' : '' ?>" data-m-open="m-sheet-menu">
      <i class="fa fa-th"></i><span>Más</span>
    </button>
  </nav>

  <!-- Hoja: menu completo -->
  <div class="m-sheet" id="m-sheet-menu" role="dialog" aria-modal="true" aria-label="Menú" hidden>
    <div class="m-sheet__panel">
      <div class="m-sheet__grip"></div>
      <div class="m-sheet__head"><strong>Menú</strong><button type="button" class="m-icon-btn" data-m-close aria-label="Cerrar"><i class="fa fa-times"></i></button></div>
      <div class="m-sheet__body">
        <?php foreach ($secciones as $s) { ?>
          <h4 class="m-list-title"><?= $h($s['titulo']) ?></h4>
          <ul class="m-list">
            <?php foreach ($s['items'] as $it) { $activo = $pantalla && $pantalla[0] === $it[0]; ?>
              <li><a href="<?= site_url($it[0]) ?>"<?= $activo ? ' class="is-active"' : '' ?>>
                <i class="fa <?= $it[2] ?>"></i><span><?= $h($it[1]) ?></span><i class="fa fa-angle-right m-list__chev"></i>
              </a></li>
            <?php } ?>
          </ul>
        <?php } ?>
        <ul class="m-list">
          <li><a href="<?= base_url('Auth/logout') ?>" class="m-danger"><i class="fa fa-sign-out"></i><span>Cerrar sesión</span></a></li>
        </ul>
      </div>
    </div>
  </div>

  <!-- Hoja: cuenta -->
  <div class="m-sheet" id="m-sheet-cuenta" role="dialog" aria-modal="true" aria-label="Cuenta" hidden>
    <div class="m-sheet__panel">
      <div class="m-sheet__grip"></div>
      <div class="m-sheet__head"><strong>Cuenta</strong><button type="button" class="m-icon-btn" data-m-close aria-label="Cerrar"><i class="fa fa-times"></i></button></div>
      <div class="m-sheet__body">
        <div class="m-profile">
          <span class="m-profile__avatar"><?= $h(strtoupper(function_exists('mb_substr') ? mb_substr($usuario, 0, 1, 'UTF-8') : substr($usuario, 0, 1))) ?></span>
          <div><strong><?= $h($usuario) ?></strong><span><?= $h($acc['etiqueta_finca']) ?></span></div>
        </div>
        <ul class="m-list">
          <?php if (!empty($acc['elige_finca'])) { ?>
            <li><a href="#" data-m-open="m-sheet-finca"><i class="fa fa-map-marker"></i><span>Cambiar hacienda</span><i class="fa fa-angle-right m-list__chev"></i></a></li>
          <?php } ?>
          <li><a href="<?= base_url('Auth/logout') ?>" class="m-danger"><i class="fa fa-sign-out"></i><span>Cerrar sesión</span></a></li>
        </ul>
        <p class="m-muted">Agricontrol · LIFPRODECSA</p>
      </div>
    </div>
  </div>

  <?php if (!empty($acc['elige_finca'])) { ?>
  <!-- Hoja: hacienda (mismas opciones que la barra de escritorio, Hacienda/elegir) -->
  <div class="m-sheet" id="m-sheet-finca" role="dialog" aria-modal="true" aria-label="Hacienda" hidden>
    <div class="m-sheet__panel">
      <div class="m-sheet__grip"></div>
      <div class="m-sheet__head"><strong>Hacienda que se muestra</strong><button type="button" class="m-icon-btn" data-m-close aria-label="Cerrar"><i class="fa fa-times"></i></button></div>
      <div class="m-sheet__body">
        <ul class="m-list m-list--check">
          <li><a href="<?= base_url('Hacienda/elegir/todas') ?>"<?= $acc['finca_activa'] === null ? ' class="is-active"' : '' ?>>
            <i class="fa fa-globe"></i><span><?= $acc['permitidas'] === null ? 'Todas las haciendas' : 'Todas mis haciendas' ?></span>
            <?php if ($acc['finca_activa'] === null) { ?><i class="fa fa-check m-list__chev"></i><?php } ?></a></li>
          <?php foreach ($acc['opciones_finca'] as $idFinca => $nombreFinca) { $sel = $acc['finca_activa'] === $idFinca; ?>
            <li><a href="<?= base_url('Hacienda/elegir/' . (int) $idFinca) ?>"<?= $sel ? ' class="is-active"' : '' ?>>
              <i class="fa fa-map-marker"></i><span><?= $h($nombreFinca) ?></span>
              <?php if ($sel) { ?><i class="fa fa-check m-list__chev"></i><?php } ?></a></li>
          <?php } ?>
        </ul>
      </div>
    </div>
  </div>
  <?php } ?>

  <script>window.M_INICIO = <?= json_encode(site_url('Inicio/movil')) ?>;</script>
  <?php if ($menu['fijo']) { // Etapa de poscosecha: guardar o cancelar vuelve a la partida. ?>
  <script>
    window.list_url = <?= json_encode($menu['url']) ?>;
    window.volverGuardado = function () { return window.list_url; };
  </script>
  <?php } ?>
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap/dist/js/bootstrap.min.js"></script>
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/moment/min/moment.min.js"></script>
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap-daterangepicker/daterangepicker.js"></script>
  <script src="<?= $v('movil.js') ?>"></script>
</body>
</html>
