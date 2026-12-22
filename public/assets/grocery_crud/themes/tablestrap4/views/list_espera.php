<?php
/*
 * Contenedor del listado mientras llegan los datos: el mismo buscador, titulos
 * y area con scroll que quedan al final, con barras grises en vez de valores.
 * La pagina sale sin consultar las filas; este script las pide a la misma URL
 * con gc_datos=1 (ver showList en Grocery_CRUD.php) y datatables.js las coloca.
 * Lo usan los dos temas, tablestrap4 y tablestrap4_datefilter.
 */
$h = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); };
$titulos = array();
foreach ($columns as $column) { $titulos[] = $column->display_as; }
$con_acciones = !$unset_delete || !$unset_edit || !$unset_read || !empty($actions);
$anchos = array(70, 55, 85, 45, 65, 60, 75);
$consulta = $_GET;
$consulta['gc_completo'] = 1;
?>
<p class="gc-aviso-lector" role="status"></p>
<div class="dataTables_wrapper gc-espera" aria-busy="true">
	<div class="row container-fluid">
		<div class="col-md-3"></div>
		<div class="col-md-9 hidden-xs"><div class="dataTables_filter"><label><?php echo $this->l('list_search'); ?>:<input type="search" class="form-control form-control-sm" disabled></label></div></div>
	</div>
	<div class="table-responsive gc-scroll">
		<table cellpadding="0" cellspacing="0" border="0" class="display groceryCrudTable gc-espera-tabla table table-striped dataTable">
			<thead><tr>
				<?php foreach ($titulos as $titulo) { ?><th class="sorting"><?php echo $titulo; ?></th><?php } ?>
				<?php if ($con_acciones) { ?><th class="actions sorting"><?php echo $this->l('list_actions'); ?></th><?php } ?>
			</tr></thead>
			<tbody aria-hidden="true">
				<?php for ($f = 0; $f < 10; $f++) { ?>
				<tr>
					<?php foreach ($titulos as $c => $titulo) { ?><td data-label="<?php echo $h(html_entity_decode(strip_tags($titulo), ENT_QUOTES, 'UTF-8')); ?>"><span class="m-val"><i class="gc-barra" style="width:<?php echo $anchos[($f * 3 + $c) % 7]; ?>%"></i></span></td><?php } ?>
					<?php if ($con_acciones) { ?><td class="actions"><i class="gc-barra gc-barra--boton"></i></td><?php } ?>
				</tr>
				<?php } ?>
			</tbody>
		</table>
	</div>
	<div class="panel-footer"><div class="dataTables_info">Cargando datos…</div></div>
	<noscript><p><a href="?<?php echo $h(http_build_query($consulta)); ?>">Ver los datos</a></p></noscript>
</div>
<script>
(function () {
	var ESPERA_MAX = 120000; // una consulta de 6 meses tarda unos segundos
	var caja = document.currentScript.previousElementSibling, zona = caja.parentNode;
	var estado = zona.querySelector('.gc-aviso-lector');
	var url = new URL(location.href);
	url.searchParams.set('gc_datos', '1');
	url.hash = '';

	// Medidas de la ultima vez en esta pantalla: los titulos no se corren al llegar los datos.
	try {
		var m = JSON.parse(localStorage.getItem('gc_medidas_' + unique_hash)), ths = caja.querySelectorAll('th');
		if (m && m.anchos.length === ths.length && ths[0].offsetWidth) {
			var suma = 0;
			ths.forEach(function (th, i) { th.style.boxSizing = 'border-box'; th.style.width = m.anchos[i] + 'px'; suma += m.anchos[i]; });
			caja.querySelector('table').style.cssText = 'table-layout: fixed; max-width: none; width: ' + suma + 'px';
			caja.querySelector('.gc-scroll').style.height = m.alto + 'px';
		}
	} catch (e) {}

	var pagina = new Promise(function (listo) {
		if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', listo); } else { listo(); }
	});

	function fallo(texto, boton, accion) {
		var aviso = document.createElement('div'), b = document.createElement('button');
		aviso.className = 'alert alert-warning gc-fallo';
		aviso.setAttribute('role', 'alert');
		aviso.textContent = texto + ' ';
		b.type = 'button'; b.className = 'btn btn-default'; b.textContent = boton;
		b.addEventListener('click', function () { aviso.remove(); accion(); });
		aviso.appendChild(b);
		caja.hidden = true;
		estado.textContent = '';
		zona.appendChild(aviso);
	}

	function pedir() {
		caja.hidden = false;
		setTimeout(function () { if (caja.isConnected && !caja.hidden) { estado.textContent = 'Cargando datos'; } }, 100);
		var corte = new AbortController(), reloj = setTimeout(function () { corte.abort(); }, ESPERA_MAX);
		var datos = fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: corte.signal }).then(function (r) {
			if (r.redirected && /auth\/login/i.test(r.url)) { throw new Error('sesion'); }
			if (!r.ok) { throw new Error('servidor ' + r.status); }
			return r.text();
		}).then(function (html) {
			// Una pagina de error o cortada a la mitad no termina en </table>.
			if (!/<\/table>\s*$/.test(html)) { throw new Error('respuesta incompleta'); }
			return html;
		});
		datos.finally(function () { clearTimeout(reloj); }).catch(function () {});

		Promise.all([datos, pagina]).then(function (r) {
			// Sin los scripts del tema se muestra la tabla simple: mejor eso que nada.
			if (window.gcColocarDatos) { window.gcColocarDatos(zona, r[0]); } else { zona.innerHTML = '<div class="table-responsive gc-scroll">' + r[0] + '</div>'; }
		}).catch(function (e) {
			if (window.console) { console.error(e); }
			if (e.message === 'sesion') { fallo('Su sesión terminó.', 'Ingresar de nuevo', function () { location.reload(); }); }
			else { fallo('No se pudieron cargar los datos. Revise su conexión o pruebe con menos días.', 'Reintentar', pedir); }
		});
	}
	pedir();
})();
</script>
