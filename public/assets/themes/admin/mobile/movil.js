/*
 * Interfaz movil de Agricontrol (plantilla themes/admin/index_mobile.php).
 * JavaScript plano: Grocery CRUD puede cargar un segundo jQuery y este archivo
 * no debe depender de cual quede en window.$.
 */
(function () {
  'use strict';

  /* ---------- Hojas inferiores ---------- */
  var abierta = null;

  function abrir(id) {
    var hoja = document.getElementById(id);
    if (!hoja) { return; }
    if (abierta && abierta !== hoja) { abierta.hidden = true; }
    hoja.hidden = false;
    abierta = hoja;
    document.body.classList.add('m-sheet-abierta');
    var foco = hoja.querySelector('a, button');
    if (foco) { foco.focus({ preventScroll: true }); }
  }

  function cerrar() {
    if (!abierta) { return; }
    abierta.hidden = true;
    abierta = null;
    document.body.classList.remove('m-sheet-abierta');
  }

  document.addEventListener('click', function (e) {
    var abre = e.target.closest('[data-m-open]');
    if (abre) { e.preventDefault(); abrir(abre.getAttribute('data-m-open')); return; }
    if (e.target.closest('[data-m-close]')) { cerrar(); return; }
    if (e.target.classList && e.target.classList.contains('m-sheet')) { cerrar(); return; }
    var volver = e.target.closest('[data-m-back]');
    if (volver) {
      e.preventDefault();
      // Si se llego desde otra pantalla de la app se vuelve atras; si no, al inicio.
      var mismoSitio = document.referrer && document.referrer.indexOf(location.origin) === 0 && document.referrer !== location.href;
      if (mismoSitio && history.length > 1) { history.back(); } else { location.href = window.M_INICIO; }
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cerrar(); } });

  /* ---------- Listados de Grocery CRUD como tarjetas ---------- */
  // Cada celda recibe data-label con el texto de su encabezado; el CSS lo muestra
  // como etiqueta. Se repite en cada redibujado de DataTables (busqueda, orden).
  function etiquetar(tabla) {
    if (tabla.classList.contains('gc-espera-tabla')) { return; } // la precarga ya trae sus titulos
    var ths = tabla.querySelectorAll('thead th');
    if (!ths.length) { return; }
    var nombres = [];
    for (var i = 0; i < ths.length; i++) { nombres.push((ths[i].textContent || '').replace(/\s+/g, ' ').trim()); }
    // Copia: la lista viva se recalcula con cada cambio y con miles de filas tarda segundos.
    var filas = tabla.tBodies.length ? Array.prototype.slice.call(tabla.tBodies[0].rows) : [];
    for (var f = 0; f < filas.length; f++) {
      if (filas[f].mLista) { continue; } // DataTables reutiliza las mismas filas al buscar u ordenar
      filas[f].mLista = true;
      var celdas = Array.prototype.slice.call(filas[f].cells);
      for (var c = 0; c < celdas.length; c++) {
        var td = celdas[c];
        if (td.getAttribute('data-label') === null && nombres[c] !== undefined) { td.setAttribute('data-label', nombres[c]); }
        // El texto suelto dentro de un flex no puede partirse: se envuelve una vez.
        if (!td.classList.contains('actions') && !td.classList.contains('dataTables_empty') && !(td.firstElementChild && td.firstElementChild.classList.contains('m-val'))) {
          var val = document.createElement('span');
          val.className = 'm-val';
          while (td.firstChild) { val.appendChild(td.firstChild); }
          td.appendChild(val);
        }
        if (!td.classList.contains('actions') && !td.classList.contains('dataTables_empty')) {
          td.classList.toggle('m-vacio', (td.textContent || '').trim() === '' && !td.querySelector('img, input, a'));
        }
      }
    }
  }

  // datatables.js la llama antes de mostrar los datos: las tarjetas entran con sus titulos.
  window.mEtiquetar = etiquetar;

  // "Atras" desde el detalle vuelve a la misma tarjeta. El navegador ya no puede hacerlo
  // solo, porque los datos llegan despues que la pagina.
  var claveLugar = 'm_lugar_' + location.href;
  window.addEventListener('pagehide', function () {
    try {
      var el = document.elementFromPoint(window.innerWidth / 2, 120), fila = el && el.closest('.groceryCrudTable:not(.gc-espera-tabla) tbody tr[id]');
      if (fila) { sessionStorage.setItem(claveLugar, JSON.stringify([fila.id, fila.getBoundingClientRect().top])); } else { sessionStorage.removeItem(claveLugar); }
    } catch (e) {}
  });
  window.mVolverAlLugar = function (tabla) {
    try {
      var nav = performance.getEntriesByType('navigation')[0], lugar = JSON.parse(sessionStorage.getItem(claveLugar));
      if (!lugar || !nav || nav.type !== 'back_forward') { return; }
      var fila = tabla.querySelector('tr[id="' + lugar[0] + '"]');
      // Dos pasadas: la altura real de las tarjetas se conoce recien al dibujarlas.
      var ir = function () { if (fila) { window.scrollBy(0, fila.getBoundingClientRect().top - lugar[1]); } };
      ir();
      requestAnimationFrame(function () { ir(); requestAnimationFrame(ir); });
    } catch (e) {}
  };

  /* ---------- Tablas anchas: scroll horizontal ---------- */
  function envolver(tabla) {
    if (tabla.classList.contains('groceryCrudTable')) { return; }
    if (tabla.closest('#crudForm, .dataTables_scroll, .daterangepicker, .m-hscroll, .m-sheet, .ui-datepicker, .chosen-container')) { return; }
    var padre = tabla.parentNode;
    if (!padre || padre.nodeType !== 1) { return; }
    // Ya tiene su propio scroll horizontal (DataTables scrollX, etc.)
    var estilo = window.getComputedStyle(padre);
    if (estilo.overflowX === 'auto' || estilo.overflowX === 'scroll') { padre.classList.add('m-hscroll'); return; }
    var caja = document.createElement('div');
    caja.className = 'm-hscroll';
    padre.insertBefore(caja, tabla);
    caja.appendChild(tabla);
    if (tabla.scrollWidth > caja.clientWidth + 8) {
      var pista = document.createElement('div');
      pista.className = 'm-hscroll-hint';
      pista.innerHTML = 'Desliza para ver más columnas<i class="fa fa-long-arrow-right"></i>';
      caja.parentNode.insertBefore(pista, caja);
    }
  }

  var pendiente = false;
  function revisar() {
    pendiente = false;
    var contenido = document.querySelector('.m-content');
    if (!contenido) { return; }
    var tablas = contenido.querySelectorAll('table');
    for (var i = 0; i < tablas.length; i++) {
      if (tablas[i].classList.contains('groceryCrudTable')) { etiquetar(tablas[i]); } else { envolver(tablas[i]); }
    }
  }
  function programar() {
    if (pendiente) { return; }
    pendiente = true;
    (window.requestAnimationFrame || setTimeout)(revisar);
  }

  /* ---------- Fechas: mismo selector que escritorio (custom.js de Gentelella) ---------- */
  function fechas() {
    var jq = window.jQuery;
    if (!jq || !jq.fn || !jq.fn.daterangepicker) { return; }
    for (var n = 1; n <= 5; n++) {
      var $c = jq('#single_cal' + n);
      if ($c.length && !$c.data('daterangepicker')) {
        $c.attr({ readonly: 'readonly', inputmode: 'none' });
        $c.daterangepicker({ singleDatePicker: true, singleClasses: 'picker_' + n, opens: 'center' });
        // Ventana flotante: el fondo no se desplaza mientras esta abierta.
        $c.on('show.daterangepicker', function () { document.body.classList.add('m-cal-abierto'); });
        $c.on('hide.daterangepicker', function () { document.body.classList.remove('m-cal-abierto'); });
      }
    }
  }

  function iniciar() {
    revisar();
    fechas();
    if (window.MutationObserver) {
      var contenido = document.querySelector('.m-content');
      if (contenido) { new MutationObserver(programar).observe(contenido, { childList: true, subtree: true }); }
    }
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', iniciar); } else { iniciar(); }
  window.addEventListener('load', function () { revisar(); fechas(); });
})();
