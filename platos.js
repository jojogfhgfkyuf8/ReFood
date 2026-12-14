require("dotenv").config();
const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");

let cachedIdColumn;
 
async function obtenerColumnaId() {
    if (cachedIdColumn) {
        return cachedIdColumn;
    }
 
    const [filas] = await conexion.execute(`
        SELECT COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'platos'
          AND COLUMN_KEY = 'PRI'
        LIMIT 1
    `);
 
    cachedIdColumn = filas[0]?.COLUMN_NAME || 'IdPlatos';
    return cachedIdColumn;
}
 
function obtenerCamposPlato(body = {}) {
    return {
        nombre_plato: body.Nombre_Plato ?? body.Nombre_Platos ?? body.nombre_plato ?? body.name,
        descripcion_plato: body.Descripcion_Plato ?? body.Descripcion_Platos ?? body.descripcion_plato ?? body.description,
        precio_plato: body.Precio_Plato ?? body.Precio_Platos ?? body.precio_plato ?? body.price,
        foto_plato: body.Imagen_Plato ?? body.Foto_Platos ?? body.foto_plato ?? body.photo,
        disponible: body.Disponible_Plato ?? body.disponible ?? true,
        id_restaurante: body.IdRestaurantes ?? body.id_restaurante ?? null
    };
}
 
function validarCamposPlato(campos) {
    const textos = [
        ['nombre_plato', 'Nombre_Platos', 50],
        ['descripcion_plato', 'Descripcion_Platos', 200],
        ['foto_plato', 'Imagen_Plato', 255]
    ];
 
    for (const [campo, nombre, longitudMaxima] of textos) {
        if (typeof campos[campo] !== 'string' || !campos[campo].trim()) {
            return `El campo ${nombre} es obligatorio`;
        }
        if (campos[campo].trim().length > longitudMaxima) {
            return `${nombre} supera la longitud máxima permitida (${longitudMaxima})`;
        }
    }
 
    if (campos.precio_plato === '' || campos.precio_plato === null ||
        campos.precio_plato === undefined) {
        return 'El campo Precio_Platos es obligatorio';
    }
 
    const precio = Number(String(campos.precio_plato).replace(',', '.'));
    if (!Number.isFinite(prfdecio) || precio < 0) {
        return 'Precio_Platos debe ser un número positivo';
    }
    if (String(precio).length > 10) {
        return 'Precio_Plato supera la longitud máxima permitida (10)';
    }
    if (precio > 999.99) {
        return 'Precio_Plato supera el máximo permitido (999.99)';
    }
 
    if (typeof campos.disponible === 'string') {
        campos.disponible = ['1', 'true', 'si', 'sí', 'activo'].includes(
            campos.disponible.toLowerCase()
        ) ? 1 : 0;
    } else {
        campos.disponible = campos.disponible ? 1 : 0;
    }
 
    if (campos.id_restaurante !== null && campos.id_restaurante !== '' &&
        campos.id_restaurante !== undefined) {
        campos.id_restaurante = Number(campos.id_restaurante);
        if (!Number.isInteger(campos.id_restaurante) || campos.id_restaurante <= 0) {
            return 'IdRestaurantes debe ser un identificador válido';
        }
    } else {
        campos.id_restaurante = null;
    }
 
    campos.nombre_plato = campos.nombre_plato.trim();
    campos.descripcion_plato = campos.descripcion_plato.trim();
    campos.foto_plato = campos.foto_plato.trim();
    campos.precio_plato = precio;
 
    return null;
}
 
function validarId(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}
 
function convertirRespuesta(row) {
    if (!row) {
        return row;
    }
    return {
        id: row.IdPlato ?? row.IdPlatos ?? row.idPlato ?? row.id,
        Nombre_Plato: row.Nombre_Plato,
        Descripcion_Plato: row.Descripcion_Plato,
        Precio_Plato: row.Precio_Plato,
        Disponible_Plato: row.Disponible_Plato,
        Imagen_Plato: row.Imagen_Plato,
        IdRestaurantes: row.IdRestaurantes,
        nombre_plato: row.Nombre_Plato,
        descripcion_plato: row.Descripcion_Plato,
        precio_plato: row.Precio_Plato,
        disponible: row.Disponible_Plato,
        foto_plato: row.Imagen_Plato
    };
}
 
function manejarErrorBaseDatos(error, res, operacion) {
    console.error(`Error al ${operacion}:`, error);
 
    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Ya existe un plato con ese nombre' });
    }
    if (error.code === 'ECONNREFUSED' || error.code === 'PROTOCOL_CONNECTION_LOST') {
        return res.status(503).json({ error: 'La base de datos no está disponible' });
    }
    if (error.code === 'ER_BAD_FIELD_ERROR') {
        return res.status(500).json({ error: 'La estructura de la tabla platos no coincide con la API' });
    }
 
    return res.status(500).json({ error: 'Error interno del servidor' });
}
 
const router = express.Router();
 
router.get('/', async (req, res) => {
    try {
        const [filas] = await conexion.execute('SELECT * FROM platos');
        res.json(filas.map(convertirRespuesta));
    } catch (error) {
        manejarErrorBaseDatos(error, res, 'obtener los platos');
    }
});
 
router.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) {
        return res.status(400).json({ error: 'El id no es válido' });
    }
 
    try {
        const idColumn = await obtenerColumnaId();
        const [filas] = await conexion.execute(
            `SELECT * FROM platos WHERE \`${idColumn}\` = ?`,
            [id]
        );
 
        if (filas.length === 0) {
            return res.status(404).json({ error: 'Plato no encontrado' });
        }
        res.json(convertirRespuesta(filas[0]));
    } catch (error) {
        manejarErrorBaseDatos(error, res, 'obtener el plato');
    }
});
 
router.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposPlato(req.body || {});
        const errorValidacion = validarCamposPlato(campos);
        if (errorValidacion) {
            return res.status(400).json({ error: errorValidacion });
        }
 
        const [result] = await conexion.execute(
            'INSERT INTO platos (Nombre_Plato, Descripcion_Plato, Precio_Plato, Disponible_Plato, Imagen_Plato, IdRestaurantes) VALUES (?, ?, ?, ?, ?, ?)',
            [campos.nombre_plato, campos.descripcion_plato, campos.precio_plato, campos.disponible, campos.foto_plato, campos.id_restaurante]
        );
 
        res.status(201).json({
            message: 'Plato creado correctamente',
            plato: {
                id: result.insertId,
                nombre_plato: campos.nombre_plato,
                descripcion_plato: campos.descripcion_plato,
                precio_plato: campos.precio_plato,
                disponible: campos.disponible,
                foto_plato: campos.foto_plato,
                id_restaurante: campos.id_restaurante
            }
        });
    } catch (error) {
        manejarErrorBaseDatos(error, res, 'crear el plato');
    }
});
 
router.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) {
        return res.status(400).json({ error: 'El id no es válido' });
    }
 
    try {
        const campos = obtenerCamposPlato(req.body || {});
        const errorValidacion = validarCamposPlato(campos);
        if (errorValidacion) {
            return res.status(400).json({ error: errorValidacion });
        }
 
        const idColumn = await obtenerColumnaId();
        const [result] = await conexion.execute(
            `UPDATE platos SET Nombre_Plato = ?, Descripcion_Plato = ?, Precio_Plato = ?, Disponible_Plato = ?, Imagen_Plato = ?, IdRestaurantes = ? WHERE \`${idColumn}\` = ?`,
            [campos.nombre_plato, campos.descripcion_plato, campos.precio_plato, campos.disponible, campos.foto_plato, campos.id_restaurante, id]
        );
 
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Plato no encontrado' });
        }
 
        res.json({
            message: 'Plato actualizado correctamente',
            plato: {
                id,
                nombre_plato: campos.nombre_plato,
                descripcion_plato: campos.descripcion_plato,
                precio_plato: campos.precio_plato,
                disponible: campos.disponible,
                foto_plato: campos.foto_plato,
                id_restaurante: campos.id_restaurante
            }
        });
    } catch (error) {
        manejarErrorBaseDatos(error, res, 'actualizar el plato');
    }
});
 
router.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) {
        return res.status(400).json({ error: 'El id no es válido' });
    }
 
    try {
        const idColumn = await obtenerColumnaId();
        const [result] = await conexion.execute(
            `DELETE FROM platos WHERE \`${idColumn}\` = ?`,
            [id]
        );
 
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Plato no encontrado' });
        }
        res.json({ message: 'Plato eliminado correctamente' });
    } catch (error) {
        manejarErrorBaseDatos(error, res, 'eliminar el plato');
    }
});
 
app.use('/api/platos', router);
 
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
        console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
}
 
module.exports = app;
 
 
Platos
 
const pedidosRouter = express.Router();
const ESTADOS_PEDIDO = new Set(['Correcto', 'Pendiente', 'Denegado']);
 
function obtenerCamposPedido(body = {}) {
    return {
        fecha: body.Fecha_Pedido ?? body.fecha_pedido ?? null,
        estado: body.Estado_Pedido ?? body.estado_pedido ?? 'Pendiente',
        numero: body.Numero_Objetos_Pedido ?? body.numero_objetos ?? body.cantidad,
        total: body.Total_Pedido ?? body.total_pedido ?? body.total,
        id_usuario: body.IdUsuarios ?? body.id_usuario ?? body.usuario_id,
        id_plato: body.IdPlato ?? body.id_plato ?? body.plato_id
    };
}
 
async function validarCamposPedido(campos) {
    campos.numero = Number(campos.numero);
    campos.id_usuario = Number(campos.id_usuario);
    campos.id_plato = Number(campos.id_plato);
 
    if (!Number.isInteger(campos.numero) || campos.numero <= 0) {
        return 'Numero_Objetos_Pedido debe ser un entero positivo';
    }
    if (!Number.isInteger(campos.id_usuario) || campos.id_usuario <= 0) {
        return 'IdUsuarios debe ser un identificador válido';
    }
    if (!Number.isInteger(campos.id_plato) || campos.id_plato <= 0) {
        return 'IdPlato debe ser un identificador válido';
    }
    if (!ESTADOS_PEDIDO.has(campos.estado)) {
        return 'Estado_Pedido debe ser Correcto, Pendiente o Denegado';
    }
    if (!(await existeRegistro('usuarios', 'IdUsuarios', campos.id_usuario))) {
        return 'El usuario indicado no existe';
    }
    if (!(await existeRegistro('platos', 'IdPlato', campos.id_plato))) {
        return 'El plato indicado no existe';
    }
 
    if (campos.total == null || campos.total === '') {
        const [filas] = await conexion.execute(
            'SELECT Precio_Plato FROM platos WHERE IdPlato=?',
            [campos.id_plato]
        );
        campos.total = Number(filas[0].Precio_Plato) * campos.numero;
    } else {
        campos.total = Number(String(campos.total).replace(',', '.'));
    }
 
    if (!Number.isFinite(campos.total) || campos.total < 0 || campos.total > 999.99) {
        return 'Total_Pedido debe estar entre 0 y 999.99';
    }
    campos.total = Number(campos.total.toFixed(2));
 
    if (campos.fecha == null || campos.fecha === '') {
        campos.fecha = new Date().toISOString().slice(0, 19).replace('T', ' ');
    } else {
        const fecha = new Date(campos.fecha);
        if (Number.isNaN(fecha.getTime())) {
            return 'Fecha_Pedido no es válida';
        }
        campos.fecha = fecha.toISOString().slice(0, 19).replace('T', ' ');
    }
 
    return null;
}
 
pedidosRouter.get('/', async (req, res) => {
    try {
        const [filas] = await conexion.execute(`
            SELECT p.*, u.Nombre_Usuarios, u.Correo_Usuarios, pl.Nombre_Plato, pl.Imagen_Plato
            FROM pedidos p
            LEFT JOIN usuarios u ON u.IdUsuarios = p.IdUsuarios
            LEFT JOIN platos pl ON pl.IdPlato = p.IdPlato
            ORDER BY p.IdPedido DESC
        `);
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener los pedidos');
    }
});
 
pedidosRouter.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await conexion.execute(`
            SELECT p.*, u.Nombre_Usuarios, u.Correo_Usuarios, pl.Nombre_Plato, pl.Imagen_Plato
            FROM pedidos p
            LEFT JOIN usuarios u ON u.IdUsuarios = p.IdUsuarios
            LEFT JOIN platos pl ON pl.IdPlato = p.IdPlato
            WHERE p.IdPedido=?
        `, [id]);
        if (!filas.length) return res.status(404).json({ error: 'Pedido no encontrado' });
        res.json(filas[0]);
    } catch (error) {
        manejarError(error, res, 'obtener el pedido');
    }
});
 
pedidosRouter.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposPedido(req.body || {});
        const error = await validarCamposPedido(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await conexion.execute(
            'INSERT INTO pedidos (Fecha_Pedido, Estado_Pedido, Numero_Objetos_Pedido, Total_Pedido, IdUsuarios, IdPlato) VALUES (?, ?, ?, ?, ?, ?)',
            [campos.fecha, campos.estado, campos.numero, campos.total, campos.id_usuario, campos.id_plato]
        );
        res.status(201).json({
            message: 'Pedido creado correctamente',
            pedido: { id: result.insertId, ...campos }
        });
    } catch (error) {
        manejarError(error, res, 'crear el pedido');
    }
});
 
pedidosRouter.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const campos = obtenerCamposPedido(req.body || {});
        const error = await validarCamposPedido(campos);
        if (error) return res.status(400).json({ error });
 
        const [result] = await conexion.execute(
            'UPDATE pedidos SET Fecha_Pedido=?, Estado_Pedido=?, Numero_Objetos_Pedido=?, Total_Pedido=?, IdUsuarios=?, IdPlato=? WHERE IdPedido=?',
            [campos.fecha, campos.estado, campos.numero, campos.total, campos.id_usuario, campos.id_plato, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Pedido no encontrado' });
        res.json({ message: 'Pedido actualizado correctamente', pedido: { id, ...campos } });
    } catch (error) {
        manejarError(error, res, 'actualizar el pedido');
    }
});
 
pedidosRouter.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [result] = await conexion.execute('DELETE FROM pedidos WHERE IdPedido=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Pedido no encontrado' });
        res.json({ message: 'Pedido eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el pedido');
    }
});
 
app.use('/api/pedidos', pedidosRouter);
 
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