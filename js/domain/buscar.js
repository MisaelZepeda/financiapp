// Buscador: compara sin acentos ni mayúsculas y pide que aparezcan todas las palabras.

import { normalizar } from './autocategoria.js';

// "$1,250.50" → "1250.50"; lo demás se queda igual.
const limpiarPalabra = (p) => /^\$?[\d,]+(\.\d*)?$/.test(p) ? p.replace(/[$,]/g, '') : p;
export const palabrasDe = (q) => normalizar(q).split(/\s+/).map(limpiarPalabra).filter(Boolean);

export function coincide(texto, q) {
    const t = normalizar(texto);
    return palabrasDe(q).every(p => t.includes(p));
}

// Todo lo que se puede buscar de un movimiento. `cuentas` y `categorias`: id → { nombre }.
export function textoDeMovimiento(t, cuentas, categorias) {
    const cats = t.partes?.length ? t.partes.map(p => p.categoriaId) : [t.categoriaId];
    return [t.desc, ...cats.map(c => categorias[c]?.nombre), cuentas[t.cuentaId]?.nombre, cuentas[t.cuentaDestinoId]?.nombre,
        t.paraTercero, t.abonoDe, t.monto, Number(t.monto || 0).toFixed(2), ...(t.etiquetas || []).map(e => '#' + e)].filter(Boolean).join(' ');
}

// Resultados por grupo. Los que empiezan con lo buscado van primero.
export function buscarTodo(q, { secciones = [], cuentas = [], categorias = [], metas = [], recurrentes = [], personas = [], transacciones = [] }) {
    const palabras = palabrasDe(q);
    if (!palabras.length || palabras.join('').length < 2) return null;
    const porId = (l) => Object.fromEntries(l.map(x => [x.id, x]));
    const cs = porId(cuentas), cats = porId(categorias);
    const filtrar = (lista, texto, nombre) => lista.filter(x => coincide(texto(x), q))
        .sort((a, b) => normalizar(nombre(b)).startsWith(palabras[0]) - normalizar(nombre(a)).startsWith(palabras[0]));
    return {
        secciones: filtrar(secciones, s => `${s.titulo} ${s.claves}`, s => s.titulo),
        cuentas: filtrar(cuentas, c => [c.nombre, c.banco, c.digitos].filter(Boolean).join(' '), c => c.nombre),
        categorias: filtrar(categorias, c => c.nombre, c => c.nombre),
        metas: filtrar(metas, m => m.nombre, m => m.nombre),
        recurrentes: filtrar(recurrentes, r => `${r.desc} ${r.monto}`, r => r.desc),
        personas: filtrar(personas, p => p.nombre, p => p.nombre),
        movimientos: transacciones.filter(t => coincide(textoDeMovimiento(t, cs, cats), q)),
    };
}
