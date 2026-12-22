<?php
/* Pantalla de inicio de la interfaz movil (Inicio/movil). Menu: helpers/movil_helper.php */
$CI =& get_instance();
$CI->load->helper('movil');
$acc = acceso_usuario();
$h = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); };
$hora = (int) date('G');
$saludo = $hora < 12 ? 'Buenos días' : ($hora < 19 ? 'Buenas tardes' : 'Buenas noches');
$nombre = $CI->session->userdata('username');
?>
<section class="m-home">
  <div class="m-hero">
    <span class="m-hero__hi"><?= $h($saludo) ?>,</span>
    <strong class="m-hero__name"><?= $h($nombre) ?></strong>
    <span class="m-hero__chip"><i class="fa fa-map-marker"></i> <?= $h($acc['etiqueta_finca']) ?></span>
  </div>

  <?php foreach (movil_menu($acc) as $s) { ?>
    <h3 class="m-home__title"><i class="fa <?= $s['icono'] ?>"></i> <?= $h($s['titulo']) ?></h3>
    <div class="m-grid">
      <?php foreach ($s['items'] as $it) { ?>
        <a class="m-tile m-tile--<?= $h($s['id']) ?>" href="<?= site_url($it[0]) ?>">
          <span class="m-tile__icon"><i class="fa <?= $it[2] ?>"></i></span>
          <strong><?= $h($it[1]) ?></strong>
          <small><?= $h($it[3]) ?></small>
        </a>
      <?php } ?>
    </div>
  <?php } ?>
</section>
