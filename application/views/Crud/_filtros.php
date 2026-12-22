<?php defined('BASEPATH') OR exit('No direct script access allowed');
// Filtros de 1 a n valores (helpers/filtros_helper.php). Va dentro del formulario
// de fechas; lo usan igual el escritorio y la plantilla movil.
if (empty($filtros['filtros'])) { return; }
$h = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); };
?>
<div class="flt" id="flt" data-url="<?= $h(site_url('Filtros/opciones/' . $filtros['pantalla'])) ?>"
     style="float: left; clear: both; width: 100%; padding: 8px 0; grid-column: 1 / -1">
    <?php foreach ($filtros['filtros'] as $clave => $f): ?>
    <details class="flt-caja" data-clave="<?= $clave ?>">
        <summary><span class="flt-titulo"><?= $h($f['titulo']) ?>:</span> <span class="flt-resumen">Todos</span></summary>
        <div class="flt-panel">
            <input type="search" class="flt-buscar" placeholder="Buscar" aria-label="Buscar en <?= $h($f['titulo']) ?>" hidden>
            <div class="flt-lista"></div>
            <button type="button" class="flt-quitar">Quitar selección</button>
        </div>
    </details>
    <?php endforeach; ?>
    <?php // Solo en el telefono (movil.css): pliega los filtros sin valor elegido. ?>
    <button type="button" class="flt-mas" aria-expanded="false" aria-controls="flt"><i class="fa fa-sliders" aria-hidden="true"></i> <span>Más filtros</span></button>
</div>
<style>
    .flt-mas { display: none; }
    .flt { display: flex; flex-wrap: wrap; gap: 8px; }
    .flt-caja { position: relative; flex: 1 1 170px; max-width: 280px; min-width: 0; }
    .flt-caja > summary { display: block; list-style: none; cursor: pointer; min-height: 35px; padding: 6px 28px 6px 10px; background: #fff; border: 1px solid #aaa; color: #333; position: relative; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .flt-caja > summary::-webkit-details-marker { display: none; }
    .flt-caja > summary::after { content: "\25BE"; position: absolute; right: 10px; top: 6px; }
    .flt-caja.con-valor > summary { border-color: #1aa4de; background: #eaf6fc; }
    .flt-titulo { font-weight: 600; }
    .flt-panel { position: absolute; z-index: 1000; left: 0; min-width: 100%; width: max-content; max-width: 360px; background: #fff; border: 1px solid #aaa; box-shadow: 0 4px 12px rgba(0, 0, 0, .18); padding: 8px; }
    .flt-lista { max-height: 260px; overflow-y: auto; }
    .flt .flt-lista label { display: flex; align-items: center; gap: 8px; margin: 0; padding: 5px 4px; font-weight: 400; font-size: 14px; color: #333; cursor: pointer; }
    .flt .flt-lista label[hidden] { display: none; }
    .flt .flt-lista input { flex: 0 0 auto; margin: 0; }
    .flt .flt-buscar { width: 100%; padding: 5px 8px; margin-bottom: 6px; border: 1px solid #ccc; }
    .flt-quitar { border: 0; background: none; color: #1a6fa0; padding: 6px 4px 0; }
    .flt-vacio { margin: 0; padding: 5px 4px; color: #666; }
</style>
<script>
(function () {
    var caja = document.getElementById('flt'), form = caja.closest('form');
    var datos = <?= json_encode($filtros['filtros'], JSON_HEX_TAG | JSON_HEX_AMP) ?>;
    var elegidos = <?= json_encode((object) array_map('filtros_elegidos', array_combine(array_keys($filtros['filtros']), array_keys($filtros['filtros'])))) ?>;
    var textos = {}, pedido = 0, ultima = null;

    function pintar(d) {
        var clave = d.getAttribute('data-clave'), lista = d.querySelector('.flt-lista');
        var opciones = (datos[clave] ? datos[clave].opciones : []).slice(), marcados = elegidos[clave] || [];
        var vistos = {};
        textos[clave] = textos[clave] || {};
        opciones.forEach(function (o) { vistos[o.id] = true; textos[clave][o.id] = o.texto; });
        // Un valor elegido que ya no tiene registros sigue filtrando: se deja a la vista.
        marcados.forEach(function (id) {
            if (!vistos[id]) { opciones.unshift({ id: id, texto: (textos[clave][id] || 'Selección anterior') + ' (sin registros en estas fechas)' }); }
        });

        lista.textContent = '';
        if (!opciones.length) {
            var p = document.createElement('p');
            p.className = 'flt-vacio';
            p.textContent = 'Sin registros en estas fechas';
            lista.appendChild(p);
        }
        opciones.forEach(function (o) {
            var l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span');
            i.type = 'checkbox'; i.name = clave + '[]'; i.value = o.id; i.checked = marcados.indexOf(o.id) !== -1;
            s.textContent = o.texto;
            l.appendChild(i); l.appendChild(s); lista.appendChild(l);
        });
        var buscar = d.querySelector('.flt-buscar');
        buscar.hidden = opciones.length < 10;
        buscar.value = '';
        resumir(d);
    }

    function resumir(d) {
        var m = d.querySelectorAll('.flt-lista input:checked');
        elegidos[d.getAttribute('data-clave')] = Array.prototype.map.call(m, function (i) { return parseInt(i.value, 10); });
        d.querySelector('.flt-resumen').textContent = !m.length ? 'Todos' : (m.length === 1 ? m[0].nextSibling.textContent : m.length + ' elegidos');
        d.classList.toggle('con-valor', m.length > 0);
    }

    var cajas = Array.prototype.slice.call(caja.querySelectorAll('.flt-caja'));
    var mas = caja.querySelector('.flt-mas');
    mas.addEventListener('click', function () {
        var abierto = caja.classList.toggle('flt-abierto');
        if (!abierto) { cajas.forEach(function (d) { d.open = false; }); }
        mas.setAttribute('aria-expanded', abierto);
        mas.querySelector('span').textContent = abierto ? 'Menos filtros' : 'Más filtros';
    });
    cajas.forEach(function (d) {
        pintar(d);
        d.addEventListener('change', function () { resumir(d); });
        d.addEventListener('toggle', function () {
            if (d.open) { cajas.forEach(function (o) { if (o !== d) { o.open = false; } }); }
        });
        d.querySelector('.flt-quitar').addEventListener('click', function () {
            d.querySelectorAll('.flt-lista input').forEach(function (i) { i.checked = false; });
            resumir(d);
        });
        var buscar = d.querySelector('.flt-buscar');
        buscar.addEventListener('input', function () {
            var q = buscar.value.toLowerCase();
            d.querySelectorAll('.flt-lista label').forEach(function (l) { l.hidden = l.textContent.toLowerCase().indexOf(q) === -1; });
        });
        buscar.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); } });
    });
    document.addEventListener('click', function (e) {
        if (!e.target.closest('.flt-caja')) { cajas.forEach(function (d) { d.open = false; }); }
    });

    // Al cambiar fechas o hacienda se traen las opciones de ese periodo.
    function consulta() {
        return ['fechaDesde', 'fechaHasta', 'id_finca'].filter(function (n) { return form.elements[n]; })
            .map(function (n) { return n + '=' + encodeURIComponent(form.elements[n].value); }).join('&');
    }
    function actualizar() {
        var q = consulta();
        if (q === ultima) { return; }
        ultima = q;
        var n = ++pedido;
        fetch(caja.getAttribute('data-url') + '?' + q, { credentials: 'same-origin' })
            .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); })
            .then(function (nuevo) { if (n === pedido) { datos = nuevo; cajas.forEach(pintar); } })
            .catch(function () { if (n === pedido) { ultima = null; } });
    }
    window.addEventListener('load', function () { setTimeout(function () {
        ultima = consulta();
        var espera, programar = function () { clearTimeout(espera); espera = setTimeout(actualizar, 200); };
        // El calendario avisa con eventos de jQuery, no del navegador.
        if (window.jQuery) { window.jQuery(form).on('change apply.daterangepicker hide.daterangepicker', '[name=fechaDesde], [name=fechaHasta], [name=id_finca]', programar); }
        else { form.addEventListener('change', programar); }
    }, 50); });
})();
</script>
