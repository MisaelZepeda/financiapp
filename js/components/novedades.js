// "Novedades": explica el cambio importante de una versión. Sale una sola vez por
// usuario: al cerrarla se guarda la versión vista en ajustes/novedadVista (Firebase),
// así no se repite en otro dispositivo.

import { sel } from '../core/store.js';
import { on } from '../core/eventos.js';
import { guardarAjustes } from '../core/actions.js';
import { navegar } from '../core/router.js';
import { icon } from '../lib/icons.js';
import { abrirHoja, cerrarHoja, hojaAbierta } from './capas.js';

// Para anunciar otro cambio: sube `version` (la de sw.js) y cambia el contenido.
const NOVEDAD = {
    version: 65,
    html: `<p>Ahora puedes configurar la <b>fecha de corte</b> y la <b>fecha de pago</b> de cada tarjeta, también si te da <b>un mes o más</b> para pagar.</p>
        <div class="nov-ejemplo"><span class="fila-ico tono-accent">${icon('calendar')}</span>
            <p><b>Por ejemplo:</b> una tarjeta que corta el 7 y te da hasta el 7 del mes siguiente. Lo que cortó el 7 de diciembre se paga a más tardar el 7 de enero.</p></div>
        <p>Además, un pago hecho <b>el mismo día del corte</b> ya se descuenta de ese estado de cuenta.</p>
        <p class="hint">Tus tarjetas conservan sus fechas. Para cambiarlas, entra a la tarjeta y toca Editar.</p>`,
};

const pendiente = () => (Number(sel.ajustes().novedadVista) || 0) < NOVEDAD.version;

export function abrirNovedades() {
    abrirHoja({
        titulo: 'Novedades',
        html: `<div class="novedades">${NOVEDAD.html}</div>
            <div class="hoja-foot"><button class="btn btn-soft" data-action="novTarjetas">Ver mis tarjetas</button>
                <button class="btn btn-primary" data-action="cerrarHoja">Entendido</button></div>`,
        alCerrar: () => { guardarAjustes({ novedadVista: NOVEDAD.version }).catch(() => { /* se volverá a mostrar */ }); },
    });
}

on('novTarjetas', () => { cerrarHoja(); navegar('#/cuentas'); });

// Espera a que termine la pantalla de carga y a que no haya otra ventana abierta
// (p. ej. el registro que abre un atajo de Siri) para no interrumpir.
let esperando = false;
export function ofrecerNovedades() {
    if (esperando || !pendiente()) return;
    esperando = true;
    const intentar = () => {
        if (!pendiente()) { esperando = false; return; }
        const ocupada = !document.getElementById('cargando').hidden || hojaAbierta() || document.querySelector('.capa:not(.saliendo), .historias');
        if (ocupada) { setTimeout(intentar, 800); return; }
        esperando = false;
        abrirNovedades();
    };
    setTimeout(intentar, 600);
}
