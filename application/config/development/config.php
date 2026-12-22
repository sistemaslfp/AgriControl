<?php
defined('BASEPATH') OR exit('No direct script access allowed');

/*
 * Overrides de entorno de DESARROLLO.
 *
 * CodeIgniter hace require() de este archivo DESPUÉS de config/config.php
 * (ver system/core/Common.php::get_config), así que aquí solo se redefinen
 * las claves que cambian. $config ya viene poblado.
 *
 * IMPORTANTE: ENVIRONMENT está hardcodeado a 'development' en public/index.php,
 * por lo que este archivo se carga en CUALQUIER máquina. Por eso el override
 * es condicional: sin la variable APP_BASE_URL, no cambia nada.
 */

if ($base_url = getenv('APP_BASE_URL')) {
    // Si se entra por localhost o por una IP privada (p. ej. desde un celular en
    // la misma red), se conserva ese host; si no, los enlaces y redirecciones
    // mandarian al celular a su propio localhost. Otro host usa APP_BASE_URL tal cual.
    $host_actual = isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : '';
    if (preg_match('/^(localhost|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d{1,5})?$/D', $host_actual)) {
        $base_url = preg_replace('#^(https?://)[^/]+#', '${1}'.$host_actual, $base_url);
    }
    $config['base_url'] = $base_url;
    // Solo en Docker: con 4 cada request escribe ~40 lineas de log en el bind mount de Windows.
    $config['log_threshold'] = 1;
}
