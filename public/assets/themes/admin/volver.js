/*
 * Volver al listado con los mismos filtros (plantilla de escritorio).
 * Cada listado del menu recuerda su URL completa (fechas, hacienda, filtros) en
 * sessionStorage, que es propio de cada pestaña: dos pestañas con filtros
 * distintos no se mezclan. window.MENU sale de menu_estado() en movil_helper.php.
 */
(function () {
  'use strict';
  var MENU = window.MENU, clave = 'lista:' + MENU.ruta, claveAviso = 'lista_aviso:' + MENU.ruta;

  function leer(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  // Aviso de guardado que dejo el formulario del que se vuelve.
  function mostrarAviso(caja) {
    var aviso = leer(claveAviso);
    try { sessionStorage.removeItem(claveAviso); } catch (e) {}
    if (aviso && caja) {
      caja.textContent = aviso;
      caja.style.display = 'block';
    }
  }

  if (MENU.listado) {
    // 'success/N' repetiria el aviso de guardado al volver: se recuerda sin eso.
    guardar(clave, location.pathname.replace(/\/success(\/.*)?$/, '') + location.search);
    mostrarAviso(document.getElementById('list-report-success'));
    return;
  }

  var arriba = document.querySelector('.volver-web');
  if (arriba && leer(claveAviso)) {
    var caja = document.createElement('div');
    caja.className = 'alerta-web exito';
    caja.setAttribute('role', 'status');
    arriba.parentNode.insertBefore(caja, arriba.nextSibling);
    mostrarAviso(caja);
  }

  // Abierto en otra pestaña no hay nada guardado: se vuelve al listado sin filtros.
  var destino = MENU.fijo ? MENU.url : (leer(clave) || MENU.url);
  document.querySelectorAll('[data-volver]').forEach(function (a) { a.href = destino; });

  // Cancelar y el enlace del aviso "Guardado" usan la direccion que arma Grocery CRUD.
  if (window.list_url) {
    var original = new URL(window.list_url, location.href).href;
    window.list_url = destino;
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (a && a.href === original) { a.href = destino; }
    }, true);
  }

  // "Guardar y volver": el mismo listado filtrado, con el aviso de que se guardo.
  window.volverGuardado = function (data) {
    var t = document.createElement('div');
    t.innerHTML = data.success_message || '';
    var p = t.querySelector('p') || t;
    guardar(claveAviso, (p.firstChild ? p.firstChild.textContent : '').trim() || 'Cambios guardados.');
    return destino;
  };
})();
