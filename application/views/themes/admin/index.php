<!DOCTYPE html>
<html lang="en">

<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
  <title><?php echo $title; ?></title>
  <meta name="resource-type" content="document" />
  <meta name="robots" content="all, index, follow" />
  <meta name="googlebot" content="all, index, follow" />
  <?php
  /** -- Copy from here -- */
  if (!empty($meta))
    foreach ($meta as $name => $content) {
      echo "\n\t\t";
  ?>
    <meta name="<?php echo $name; ?>" content="<?php echo $content; ?>" /><?php
                                                                        }
                                                                      echo "\n";

                                                                      if (!empty($canonical)) {
                                                                        echo "\n\t\t";
                                                                          ?>
    <link rel="canonical" href="<?php echo $canonical ?>" /><?php

                                                                      }
                                                                      echo "\n\t";

                                                                      foreach ($css as $file) {
                                                                        echo "\n\t\t";
                                                            ?>
    <link rel="stylesheet" href="<?php echo $file; ?>" type="text/css" /><?php
                                                                        }
                                                                        echo "\n\t";

                                                                        foreach ($js as $file) {
                                                                          echo "\n\t\t";
                                                                          ?>
    <script src="<?php echo $file; ?>"></script><?php
                                                                        }
                                                                        echo "\n\t";

                                                                        /** -- to here -- */
                                                ?>

  <!-- jQuery -->
  <!-- <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/jquery/dist/jquery.min.js"></script> -->

  <!-- <script src="https://kit.fontawesome.com/6061ddfec3.js" crossorigin="anonymous"></script> -->

  <!-- Bootstrap -->
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap/dist/css/bootstrap.min.css"
    rel="stylesheet">
  <!-- Font Awesome -->
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/font-awesome/css/font-awesome.min.css"
    rel="stylesheet">
  <!-- NProgress -->
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/nprogress/nprogress.css" rel="stylesheet">
  <!-- iCheck -->
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/iCheck/skins/flat/green.css" rel="stylesheet">

  <!-- bootstrap-progressbar -->
  <link
    href="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap-progressbar/css/bootstrap-progressbar-3.3.4.min.css"
    rel="stylesheet">

  <!-- bootstrap-daterangepicker -->
  <link href="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap-daterangepicker/daterangepicker.css"
    rel="stylesheet">

  <!-- Custom Theme Style -->
  <link href="<?php echo base_url(); ?>assets/themes/admin/build/css/custom.min.css" rel="stylesheet">
  <style>
    /* custom.min.css pone overflow:auto en .dataTables_wrapper > .row y el margen negativo
       del .row dejaba el area con scroll 10px fuera del panel por cada lado. */
    .right_col .dataTables_wrapper { padding: 0 15px; }
    .right_col .dataTables_wrapper > .row { margin-left: 0; margin-right: 0; }
    .right_col .dataTables_wrapper > .row > [class*="col-"] { padding-left: 0; padding-right: 0; }
    .right_col .dataTables_wrapper .panel-footer::after { content: ""; display: table; clear: both; }
    .right_col .gc-scroll { max-height: 70vh; overflow: auto; margin-bottom: 0; }
    /* important: el CSS de DataTables se carga despues y pone position:relative en los th ordenables */
    .right_col .gc-scroll thead th { position: sticky !important; top: 0; z-index: 2; background: #fff; box-shadow: inset 0 -2px 0 #dee2e6; }
    /* Mensajes de error y exito. #infoMessage es el de Ion Auth: sin estilo pasaba
       desapercibido y el formulario parecia recargarse sin decir nada. */
    .alerta-web, #infoMessage:not(:empty) { border-radius: 4px; padding: 10px 15px; margin: 10px 0 15px; font-size: 14px; border: 1px solid #ebccd1; background: #f2dede; color: #a94442; }
    .alerta-web.exito, #infoMessage.exito:not(:empty) { border-color: #d6e9c6; background: #dff0d8; color: #3c763d; }
    .alerta-web p, #infoMessage p { margin: 0; }
    .volver-web { margin: 0; padding: 10px 10px 0; }
    /* El filtro es del listado: en un detalle o formulario no filtra nada. */
    .es-detalle div:has(> #amForm) { display: none !important; }
    #sidebar-menu .child_menu > li.current-page { background: rgba(26, 187, 156, .14); }
    #sidebar-menu .child_menu > li.current-page > a { font-weight: 700; }
    .alerta-web p + p, #infoMessage p + p { margin-top: 4px; }
  </style>
  <script>
    $(document).ready(function() {
      $('.ui-pnotify-text').remove();
    });

    // Grocery CRUD no maneja la respuesta cuando el servidor devuelve una pagina de
    // error en vez de JSON: el formulario quedaba quieto sin decir nada.
    // En 'load' y no antes: las pantallas que no llaman unset_jquery() cargan un
    // segundo jQuery, y un handler colgado del primero no ve sus peticiones.
    window.addEventListener('load', function () {
    jQuery(document).ajaxError(function (evento, xhr, ajustes) {
      if (!/\/(insert|insert_validation|update_validation|delete|delete_multiple)(\/|\?|$)/.test(ajustes.url || '')) {
        return;
      }
      var texto = 'El servidor no pudo completar la accion (codigo ' + xhr.status + '). ' +
        'Revise si el cambio se guardo antes de repetirlo; si vuelve a pasar, avise al administrador.';
      if (window.PNotify) {
        PNotify.removeAll();
        new PNotify({ title: '¡Algo ha salido mal!', text: texto, type: 'error' });
      } else {
        alert(texto);
      }
    });
    });
  </script>

  <link rel="icon" href="<?php echo base_url(); ?>/assets/themes/admin/favicon.ico" type="image/x-icon">
</head>

<body class="nav-md">
  <div class="container body">
    <div class="main_container">
      <div class="col-md-3 left_col">
        <div class="left_col scroll-view">
          <div class="navbar nav_title" style="border: 0;">
            <a href="<?php echo base_url(); ?>" class="site_title"><i class="fa fa-leaf"></i>
              <span>LIFPRODECSA</span></a>
          </div>

          <div class="clearfix"></div>

          <?php
          // Usuario sin foto propia en assets/uploads/avatars/<usuario>.png: se usa avatar.png.
          $avatar = $data_template['username'] . '.png';
          if (!is_file(FCPATH . 'assets/uploads/avatars/' . $avatar)) { $avatar = 'avatar.png'; }
          $avatar_url = base_url('assets/uploads/avatars/' . rawurlencode($avatar));
          ?>
          <!-- menu profile quick info -->
          <div class="profile clearfix">
            <div class="profile_pic">
              <img src="<?= $avatar_url ?>" alt="..."
                class="img-circle profile_img">
            </div>
            <div class="profile_info">
              <span>Bienvenido,</span>
              <h2><?= $data_template['username'] ?></h2>
              <span><?= htmlspecialchars($data_template['acceso']['etiqueta_finca'], ENT_QUOTES, 'UTF-8') ?></span>
            </div>
          </div>
          <!-- /menu profile quick info -->

          <br />

          <?php
          // Opcion activa del menu: tambien en detalles y formularios (movil_helper.php).
          get_instance()->load->helper('movil');
          $menu = menu_estado($data_template['acceso']);
          // Grupos y opciones salen de movil_menu(): el mismo menu en web y telefono.
          $bloques = array('Reportes' => array(), 'Configuración' => array());
          foreach (movil_menu($data_template['acceso']) as $s) {
            $bloques[in_array($s['id'], array('maestros', 'admin'), true) ? 'Configuración' : 'Reportes'][] = $s;
          }
          ?>
          <!-- sidebar menu -->
          <div id="sidebar-menu" class="main_menu_side hidden-print main_menu">
            <?php foreach (array_filter($bloques) as $bloque => $grupos) { ?>
            <div class="menu_section">
              <h3><?= $bloque ?></h3>
              <ul class="nav side-menu">
                <?php foreach ($grupos as $g) { $abierto = $menu['grupo'] === $g['id']; ?>
                <li<?= $abierto ? ' class="active"' : '' ?>><a><i class="fa <?= $g['icono'] ?>"></i> <?= $g['titulo'] ?> <span class="fa fa-chevron-down"></span></a>
                  <ul class="nav child_menu"<?= $abierto ? ' style="display: block"' : '' ?>>
                    <?php foreach ($g['items'] as $it) { ?>
                    <li<?= $menu['ruta'] === strtolower($it[0]) ? ' class="current-page"' : '' ?>><a href="<?= site_url($it[0]) ?>"><?= $it[1] ?></a></li>
                    <?php } ?>
                  </ul>
                </li>
                <?php } ?>
              </ul>
            </div>
            <?php } ?>
          </div>
          <!-- /sidebar menu -->

          <!-- /menu footer buttons -->
          <div class="sidebar-footer hidden-small">
            Agricontrol - LIFPRODECSA v1.2
          </div>
          <!--<div class="sidebar-footer hidden-small">
                <a data-toggle="tooltip" data-placement="top" title="Configuraci&oacute;n">
                  <span class="glyphicon glyphicon-cog" aria-hidden="true"></span>
                </a>
                <a data-toggle="tooltip" data-placement="top" title="Pendiente">
                  <span class="glyphicon glyphicon-fullscreen" aria-hidden="true"></span>
                </a>
                <a data-toggle="tooltip" data-placement="top" title="Bloquear">
                  <span class="glyphicon glyphicon-eye-close" aria-hidden="true"></span>
                </a>
                <a data-toggle="tooltip" data-placement="top" title="Cerrar sesi&oacute;n" href="<?php echo base_url('Auth/logout'); ?>">
                  <span class="glyphicon glyphicon-off" aria-hidden="true"></span>
                </a>
              </div>-->
          <!-- /menu footer buttons -->
        </div>
      </div>

      <!-- top navigation -->
      <div class="top_nav">
        <div class="nav_menu">
          <nav>
            <div class="nav toggle">
              <a id="menu_toggle"><i class="fa fa-bars"></i></a>
            </div>
            <ul class="nav navbar-nav navbar-right">
              <li class="">
                <a href="javascript:;" class="user-profile dropdown-toggle" data-toggle="dropdown"
                  aria-expanded="false">
                  <img src="<?= $avatar_url ?>"
                    alt=""><?= $data_template['username'] ?>
                  <span class=" fa fa-angle-down"></span>
                </a>
                <ul class="dropdown-menu dropdown-usermenu pull-right">
                  <!--<li><a href="javascript:;"> Perfil</a></li>
                      <li>
                        <a href="javascript:;">
                          <span class="badge bg-red pull-right">50%</span>
                          <span>Configuración</span>
                        </a>
                      </li>-->
                  <!-- <li><a href="javascript:;">Help</a></li> -->
                  <li><a href="<?php echo base_url('Auth/logout'); ?>"><i class="fa fa-sign-out pull-right"></i> Cerrar
                      sesión</a></li>
                </ul>
              </li>
              <?php if ($data_template['acceso']['elige_finca']) { $acc = $data_template['acceso']; ?>
              <!-- Selector de hacienda: solo para quien tiene mas de una (acceso_helper.php). -->
              <li class="">
                <a href="javascript:;" class="dropdown-toggle" data-toggle="dropdown" aria-expanded="false"
                  title="Hacienda que se muestra">
                  <i class="fa fa-map-marker"></i>
                  <?= htmlspecialchars($acc['etiqueta_finca'], ENT_QUOTES, 'UTF-8') ?>
                  <span class=" fa fa-angle-down"></span>
                </a>
                <ul class="dropdown-menu dropdown-usermenu pull-right">
                  <li><a href="<?php echo base_url('Hacienda/elegir/todas'); ?>">
                    <?php if ($acc['finca_activa'] === null) { ?><i class="fa fa-check pull-right"></i><?php } ?>
                    <?= $acc['permitidas'] === null ? 'Todas las haciendas' : 'Todas mis haciendas' ?></a></li>
                  <?php foreach ($acc['opciones_finca'] as $idFinca => $nombreFinca) { ?>
                  <li><a href="<?php echo base_url('Hacienda/elegir/' . (int) $idFinca); ?>">
                    <?php if ($acc['finca_activa'] === $idFinca) { ?><i class="fa fa-check pull-right"></i><?php } ?>
                    <?= htmlspecialchars($nombreFinca, ENT_QUOTES, 'UTF-8') ?></a></li>
                  <?php } ?>
                </ul>
              </li>
              <?php } ?>
            </ul>
          </nav>
        </div>
      </div>
      <!-- /top navigation -->

      <!-- page content -->
      <div class="right_col<?= $menu['volver'] ? ' es-detalle' : '' ?>" role="main">
        <?php $CI =& get_instance(); ?>
        <?php if ($CI->session->flashdata('alerta_error')) { ?>
          <div class="alerta-web"><?= htmlspecialchars($CI->session->flashdata('alerta_error'), ENT_QUOTES, 'UTF-8') ?></div>
        <?php } ?>
        <?php if ($CI->session->flashdata('alerta_exito')) { ?>
          <div class="alerta-web exito"><?= htmlspecialchars($CI->session->flashdata('alerta_exito'), ENT_QUOTES, 'UTF-8') ?></div>
        <?php } ?>
        <?php if ($menu['volver']) { ?>
          <p class="volver-web"><a href="<?= $menu['url'] ?>" class="btn btn-default" data-volver><i class="fa fa-arrow-left"></i>
            <?= htmlspecialchars($menu['texto'], ENT_QUOTES, 'UTF-8') ?></a></p>
        <?php } ?>
        <?php echo $output; ?>
      </div>
      <!-- /page content -->

      <!-- footer content -->
      <footer>
        <div class="clearfix"></div>
        <div class="pull-right">
          Life Food Products
        </div>
        <div class="clearfix"></div>
      </footer>
      <!-- /footer content -->
    </div>
  </div>


  <!-- Bootstrap -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap/dist/js/bootstrap.min.js"></script>
  <!-- FastClick -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/fastclick/lib/fastclick.js"></script>
  <!-- NProgress -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/nprogress/nprogress.js"></script>
  <!-- bootstrap-progressbar -->
  <script
    src="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap-progressbar/bootstrap-progressbar.min.js"></script>
  <!-- iCheck -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/iCheck/icheck.min.js"></script>
  <!-- Skycons -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/skycons/skycons.js"></script>

  <!-- DateJS -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/DateJS/build/date.js"></script>

  <!-- bootstrap-daterangepicker -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/vendors/moment/min/moment.min.js"></script>
  <script
    src="<?php echo base_url(); ?>assets/themes/admin/vendors/bootstrap-daterangepicker/daterangepicker.js"></script>

  <?php if ($menu['ruta'] !== '') { ?>
  <script>window.MENU = <?= json_encode($menu, JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
  <script src="<?= base_url('assets/themes/admin/volver.js') . '?v=' . @filemtime(FCPATH . 'assets/themes/admin/volver.js') ?>"></script>
  <?php } ?>

  <!-- Custom Theme Scripts -->
  <script src="<?php echo base_url(); ?>assets/themes/admin/build/js/custom.min.js"></script>

</body>

</html>