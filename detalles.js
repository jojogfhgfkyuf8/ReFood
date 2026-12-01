const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");
const bcrypt = require("bcrypt");
const detallesPedidosRouter = express.Router();
 
function obtenerCamposDetallePedido(body = {}) {
    return {
        cantidad: body.Cantidad_Pedido ?? body.cantidad_pedido ?? body.cantidad,
        precio_unitario: body.Precio_Unitario ?? body.precio_unitario,
        id_pedido: body.IdPedido ?? body.id_pedido ?? body.pedido_id
    };
}
 
async function validarCamposDetallePedido(campos) {
    campos.cantidad = Number(campos.cantidad);
    campos.id_pedido = Number(campos.id_pedido);
 
    if (!Number.isInteger(campos.cantidad) || campos.cantidad <= 0) {
        return 'Cantidad_Pedido debe ser un entero positivo';
    }
    if (campos.precio_unitario == null || String(campos.precio_unitario).trim() === '') {
        return 'Precio_Unitario es obligatorio';
    }
    campos.precio_unitario = Number(String(campos.precio_unitario).replace(',', '.'));
    if (!Number.isFinite(campos.precio_unitario) || campos.precio_unitario < 0 || campos.precio_unitario > 999.99) {
        return 'Precio_Unitario debe estar entre 0 y 999.99';
    }
    campos.precio_unitario = Number(campos.precio_unitario.toFixed(2));
 
    if (!Number.isInteger(campos.id_pedido) || campos.id_pedido <= 0) {
        return 'IdPedido debe ser un identificador válido';
    }
    if (!(await existeRegistro('pedidos', 'IdPedido', campos.id_pedido))) {
        return 'El pedido indicado no existe';
    }
 
    return null;
}
 
detallesPedidosRouter.get('/', async (req, res) => {
    try {
        const [filas] = await pool.execute('SELECT * FROM pedidos_detalles ORDER BY IdDetalle DESC');
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener los detalles de pedidos');
    }
});
 
detallesPedidosRouter.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await pool.execute('SELECT * FROM detalles_pedidos WHERE IdDetalle=?', [id]);
        if (!filas.length) return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        res.json(filas[0]);
    } catch (error) {
        manejarError(error, res, 'obtener el detalle de pedido');
    }
});
 
detallesPedidosRouter.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposDetallePedido(req.body || {});
        const error = await validarCamposDetallePedido(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await pool.execute(
            'INSERT INTO pedidos_detalles (Cantidad_Pedido, Precio_Unitario, IdPedido) VALUES (?, ?, ?)',
            [campos.cantidad, campos.precio_unitario, campos.id_pedido]
        );
        res.status(201).json({
            message: 'Detalle de pedido creado correctamente',
            detalle: {
                IdDetalle: result.insertId,
                Cantidad_Pedido: campos.cantidad,
                Precio_Unitario: campos.precio_unitario,
                IdPedido: campos.id_pedido
            }
        });
    } catch (error) {
        manejarError(error, res, 'crear el detalle de pedido');
    }
});
 
detallesPedidosRouter.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const campos = obtenerCamposDetallePedido(req.body || {});
        const error = await validarCamposDetallePedido(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await pool.execute(
            'UPDATE pedidos_detalles SET Cantidad_Pedido=?, Precio_Unitario=?, IdPedido=? WHERE IdDetalle=?',
            [campos.cantidad, campos.precio_unitario, campos.id_pedido, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        res.json({
            message: 'Detalle de pedido actualizado correctamente',
            detalle: {
                IdDetalle: id,
                Cantidad_Pedido: campos.cantidad,
                Precio_Unitario: campos.precio_unitario,
                IdPedido: campos.id_pedido
            }
        });
    } catch (error) {
        manejarError(error, res, 'actualizar el detalle de pedido');
    }
});
 
detallesPedidosRouter.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [result] = await pool.execute('DELETE FROM detalles_pedidos WHERE IdDetalle=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        res.json({ message: 'Detalle de pedido eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el detalle de pedido');
    }
});
 
app.use('/api/detalles_pedidos', detallesPedidosRouter);
 
app.get('/api/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
        res.status(503).json({ status: 'error', database: 'disconnected' });
    }
});
 
app.use((req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});
 
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Servidor ReFood corriendo en http://localhost:${PORT}`);
    });
}
 
module.exports = app;