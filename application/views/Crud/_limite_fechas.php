<?php defined('BASEPATH') OR exit('No direct script access allowed');
// Limite del rango de fechas (helpers/fechas_helper.php). Lo incluyen los filtros con Desde y Hasta.
?>
<div style="clear: both; padding: 4px 0">
    <small>Puede consultar hasta <?= FECHAS_MAX_MESES ?> meses por vez.</small>
    <?php if (fechas_recortadas()): ?>
    <div class="alert alert-warning" role="alert" style="margin: 6px 0">
        El rango pedido superaba los <?= FECHAS_MAX_MESES ?> meses. Se muestra del
        <?= htmlspecialchars(date('Y-m-d', strtotime($_GET['fechaDesde'])), ENT_QUOTES, 'UTF-8') ?> al
        <?= htmlspecialchars(date('Y-m-d', strtotime($_GET['fechaHasta'])), ENT_QUOTES, 'UTF-8') ?>.
    </div>
    <?php endif; ?>
</div>
<script>
(function () {
    var MESES = <?= FECHAS_MAX_MESES ?>, FORMATO = 'MM/DD/YYYY';

    // La plantilla crea los calendarios al terminar de cargar; esto corre despues.
    window.addEventListener('load', function () { setTimeout(function () {
        var $ = window.jQuery, desde = document.getElementById('single_cal4'), hasta = document.getElementById('single_cal5');
        if (!$ || !window.moment || !desde || !hasta) { return; }

        var ajustando = false;

        // setStartDate/setEndDate disparan 'change' en el campo: sin el freno se llama sin fin.
        function limitar() {
            if (ajustando) { return; }
            ajustando = true;
            try { ajustar(); } finally { ajustando = false; }
        }

        function ajustar() {
            var d = moment(desde.value, FORMATO);
            if (!d.isValid()) { return; }
            var tope = d.clone().add(MESES, 'months');
            var h = moment(hasta.value, FORMATO);
            if (!h.isValid() || h.isBefore(d, 'day')) { h = d.clone(); }
            if (h.isAfter(tope, 'day')) { h = tope.clone(); }
            hasta.value = h.format(FORMATO);

            var cal = $(hasta).data('daterangepicker');
            if (cal) {
                cal.minDate = d.clone().startOf('day');
                cal.maxDate = tope.clone().endOf('day');
                cal.setStartDate(h.clone());
                cal.setEndDate(h.clone());
            }
        }

        $(desde).on('apply.daterangepicker hide.daterangepicker change', limitar);
        $(hasta).on('change', limitar);
        if (desde.form) { desde.form.addEventListener('submit', limitar); }
        limitar();
    }, 0); });
})();
</script>
