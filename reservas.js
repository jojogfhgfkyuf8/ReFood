require("dotenv").config();

const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");
const bcrypt = require("bcrypt");
const reservasRouter = express.Router();
const ESTADOS_RESERVAS = new Set(['Confirmada', 'Pendiente', 'Cancelada', 'Denegada']);
 
function obtenerCamposReserva(body = {}) {
    return {
        fecha: body.Fecha_Reserva ?? body.fecha_reserva ?? null,
        numero_personas: body.Numero_Personas ?? body.numero_personas,
        estado: body.Estado_Reserva ?? body.estado_reserva ?? 'Pendiente',
        id_usuario: body.IdUsuarios ?? body.id_usuario ?? body.usuario_id,
        id_restaurante: body.IdRestaurantes ?? body.id_restaurante ?? body.restaurante_id
    };
}
 
async function validarCamposReserva(campos) {
    campos.numero_personas = Number(campos.numero_personas);
    campos.id_usuario = Number(campos.id_usuario);
    campos.id_restaurante = Number(campos.id_restaurante);
 
    if (!Number.isInteger(campos.numero_personas) || campos.numero_personas <= 0) {
        return 'Numero_Personas debe ser un entero positivo';
    }
    if (!Number.isInteger(campos.id_usuario) || campos.id_usuario <= 0) {
        return 'IdUsuarios debe ser un identificador válido';
    }
    if (!Number.isInteger(campos.id_restaurante) || campos.id_restaurante <= 0) {
        return 'IdRestaurantes debe ser un identificador válido';
    }
    if (!ESTADOS_RESERVAS.has(campos.estado)) {
        return 'Estado_Reserva debe ser Confirmada, Pendiente, Cancelada o Denegada';
    }
    if (!(await existeRegistro('usuarios', 'IdUsuarios', campos.id_usuario))) {
        return 'El usuario indicado no existe';
    }
    if (!(await existeRegistro('restaurantes', 'IdRestaurantes', campos.id_restaurante))) {
        return 'El restaurante indicado no existe';
    }
 
    if (typeof campos.fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(campos.fecha)) {
        return 'Fecha_Reserva debe tener el formato AAAA-MM-DD';
    }
    const [anio, mes, dia] = campos.fecha.split('-').map(Number);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) {
        return 'Fecha_Reserva no es válida';
    }
 
    return null;
}
 
reservasRouter.get('/', async (req, res) => {
    try {
        const [filas] = await conexion.execute('SELECT * FROM reservas ORDER BY IdReserva DESC');
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener las reservas');
    }
});
 
reservasRouter.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await conexion.execute('SELECT * FROM reservas WHERE IdReserva=?', [id]);
        if (!filas.length) return res.status(404).json({ error: 'Reserva no encontrada' });
        res.json(filas[0]);
    } catch (error) {
        manejarError(error, res, 'obtener la reserva');
    }
});
 
reservasRouter.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposReserva(req.body || {});
        const error = await validarCamposReserva(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await conexino.execute(
            'INSERT INTO reservas (Fecha_Reserva, Numero_Personas, Estado_Reserva, IdUsuarios, IdRestaurantes) VALUES (?, ?, ?, ?, ?)',
            [campos.fecha, campos.numero_personas, campos.estado, campos.id_usuario, campos.id_restaurante]
        );
        res.status(201).json({
            message: 'Reserva creada correctamente',
            reserva: {
                IdReserva: result.insertId,
                Fecha_Reserva: campos.fecha,
                Numero_Personas: campos.numero_personas,
                Estado_Reserva: campos.estado,
                IdUsuarios: campos.id_usuario,
                IdRestaurantes: campos.id_restaurante
            }
        });
    } catch (error) {
        manejarError(error, res, 'crear la reserva');
    }
});
 
reservasRouter.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const campos = obtenerCamposReserva(req.body || {});
        const error = await validarCamposReserva(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await conexion.execute(
            'UPDATE reservas SET Fecha_Reserva=?, Numero_Personas=?, Estado_Reserva=?, IdUsuarios=?, IdRestaurantes=? WHERE IdReserva=?',
            [campos.fecha, campos.numero_personas, campos.estado, campos.id_usuario, campos.id_restaurante, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Reserva no encontrada' });
        res.json({
            message: 'Reserva actualizada correctamente',
            reserva: {
                IdReserva: id,
                Fecha_Reserva: campos.fecha,
                Numero_Personas: campos.numero_personas,
                Estado_Reserva: campos.estado,
                IdUsuarios: campos.id_usuario,
                IdRestaurantes: campos.id_restaurante
            }
        });
    } catch (error) {
        manejarError(error, res, 'actualizar la reserva');
    }
});
 
reservasRouter.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [result] = await conexion.execute('DELETE FROM reservas WHERE IdReserva=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Reserva no encontrada' });
        res.json({ message: 'Reserva eliminada correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar la reserva');
    }
});
 
app.use('/api/reservas', reservasRouter);
 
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