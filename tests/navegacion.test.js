import test from 'node:test';
import assert from 'node:assert/strict';
import { direccion } from '../js/core/router.js';

test('la pantalla avanza al entrar a un detalle y regresa al salir', () => {
    assert.equal(direccion('', '/inicio'), '');
    assert.equal(direccion('/inicio', '/movimientos?mes=2026-12'), '');
    assert.equal(direccion('/cuentas', '/cuenta/nu'), 'adelante');
    assert.equal(direccion('/cuenta/nu', '/cuenta/nu/conciliar'), 'adelante');
    assert.equal(direccion('/cuenta/nu/conciliar', '/cuenta/nu'), 'atras');
    assert.equal(direccion('/planear/metas', '/mas'), 'atras');
    assert.equal(direccion('/planear/metas', '/planear/retos'), '');
});
