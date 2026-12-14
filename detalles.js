const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");
const detallesPedidosRouter = express.Router();

app.use(express.json());

function obtenerCamposDetallePedido(body = {}) {
    return {
        cantidad: body.Cantidad_Pedido ?? body.cantidad_pedido ?? body.cantidad,
        id_pedido: body.IdPedido ?? body.id_pedido ?? body.pedido_id
    };
}
 
async function validarCamposDetallePedido(campos) {
    campos.cantidad = Number(campos.cantidad);
    campos.id_pedido = Number(campos.id_pedido);
 
    if (!Number.isInteger(campos.cantidad) || campos.cantidad <= 0) {
        return 'Cantidad_Pedido debe ser un entero positivo';
    }
 
    if (!Number.isInteger(campos.id_pedido) || campos.id_pedido <= 0) {
        return 'IdPedido debe ser un identificador válido';
    }

    try {
        const [pedidos] = await conexion.execute('SELECT IdPedido FROM pedidos WHERE IdPedido = ?', [campos.id_pedido]);
        if (pedidos.length === 0) {
            return 'El pedido indicado no existe';
        }
    } catch (e) {
        console.message ( 'Ha habido un problema obteniendo el pedido.')
    }

    return null;
}
 
detallesPedidosRouter.get('/', async (req, res) => {
    try {
        const [filas] = await conexion.execute('SELECT * FROM pedidos_detalles ORDER BY IdDetalle DESC');
        res.json(filas);
    } catch (error) {
        res.status(500).json({ error: 'Error al obtener los detalles de pedidos', detalle: error.message });
    }
});
 
detallesPedidosRouter.get('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'El id no es válido' });
    }
    try {
        const [filas] = await conexion.execute('SELECT * FROM pedidos_detalles WHERE IdDetalle=?', [id]);
        if (!filas.length) {
            return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        }
        res.json(filas[0]);
    } catch (error) {
        res.status(500).json({ error: 'Error al obtener el detalle de pedido', detalle: error.message });
    }
});
 
detallesPedidosRouter.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposDetallePedido(req.body || {});
        const error = await validarCamposDetallePedido(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await conexion.execute(
            'INSERT INTO pedidos_detalles (Cantidad_Pedido, IdPedido) VALUES (?, ?)',
            [campos.cantidad, campos.id_pedido]
        );
        res.status(201).json({
            message: 'Detalle de pedido creado correctamente',
            detalle: {
                IdDetalle: result.insertId,
                Cantidad_Pedido: campos.cantidad,
                IdPedido: campos.id_pedido
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Error al crear el detalle de pedido', detalle: error.message });
    }
});
 
detallesPedidosRouter.put('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'El id no es válido' });
    }
    try {
        const campos = obtenerCamposDetallePedido(req.body || {});
        const error = await validarCamposDetallePedido(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await conexion.execute(
            'UPDATE pedidos_detalles SET Cantidad_Pedido=?, IdPedido=? WHERE IdDetalle=?',
            [campos.cantidad, campos.id_pedido, id]
        );
        if (!result.affectedRows) {
            return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        }
        res.json({
            message: 'Detalle de pedido actualizado correctamente',
            detalle: {
                IdDetalle: id,
                Cantidad_Pedido: campos.cantidad,
                IdPedido: campos.id_pedido
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Error al actualizar el detalle de pedido', detalle: error.message });
    }
});
 
detallesPedidosRouter.delete('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'El id no es válido' });
    }
    try {
        const [result] = await conexion.execute('DELETE FROM pedidos_detalles WHERE IdDetalle=?', [id]);
        if (!result.affectedRows) {
            return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        }
        res.json({ message: 'Detalle de pedido eliminado correctamente' });
    } catch (error) {
        res.status(500).json({ error: 'Error al eliminar el detalle de pedido', detalle: error.message });
    }
});
 
app.use('/api/detalles_pedidos', detallesPedidosRouter);
 
app.get('/api/health', async (req, res) => {
    try {
        await conexion.query('SELECT 1');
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

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));
app.get('/api-docs.json', (req, res) => res.json(swaggerDocs));