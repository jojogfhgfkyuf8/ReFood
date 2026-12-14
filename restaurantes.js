const conexion = require("./db");
const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");
const detallesPedidosRouter = express.Router();

app.use(express.json());


const restaurantes = express.Router();


const TIPOS_RESTAURANTE = new Set([
    'Alta cocina', 'Familiar', 'Bufet', 'Comida rápida', 'Temático', 'De autor',
    'Fusión', 'Vegetariano', 'Tradicional', 'Asiático', 'Saludable', 'Sostenible',
    'Latinoamericana', 'Europea', 'Oriente Medio', 'Africana', 'Norteamericana'
]);
const MODALIDADES_RESERVA = new Set(['Online', 'Presencial', 'Ambas', 'Ninguna']);
 
function obtenerCamposRestaurante(body = {}) {
    return {
        nombre: body.Nombre_Restaurante ?? body.nombre_restaurante ?? body.nombre,
        tipo: body.Tipo_Restaurante ?? body.tipo_restaurante ?? body.tipo,
        precio_minimo: body.Precio_Min_Restaurante ?? body.precio_min_restaurante ?? body.precio_minimo,
        precio_maximo: body.Precio_Max_Restaurante ?? body.precio_max_restaurante ?? body.precio_maximo,
        disponible: body.Disponibilidad_Restaurante ?? body.disponibilidad_restaurante ?? body.disponible,
        caracteristica: body['Característica_Restaurante'] ?? body.Caracteristica_Restaurante ?? body.caracteristica_restaurante ?? body.caracteristica,
        direccion: body.Direccion_Restaurante ?? body.direccion_restaurante ?? body.direccion,
        foto: body.Foto_Restaurante ?? body.foto_restaurante ?? body.foto,
        reservar: body.Reservar_Restaurante ?? body.reservar_restaurante ?? body.reservar,
        disponible_plato: body.Disponible_Plato_Llevar ?? body.Disponible_Plato ?? body.disponible_plato_llevar ?? body.disponible_plato,
        id_usuario: body.IdUsuarios ?? body.id_usuarios ?? body.id_usuario ?? body.usuario_id
    };
}
 
function normalizarDisponibilidad(valor) {
    if (valor === true || valor === 1 || valor === '1') return 1;
    if (valor === false || valor === 0 || valor === '0') return 0;
    if (typeof valor === 'string') {
        const normalizado = valor.trim().toLowerCase();
        if (['true', 'si', 'sí', 'activo'].includes(normalizado)) return 1;
        if (['false', 'no', 'inactivo'].includes(normalizado)) return 0;
    }
    return null;
}
 
async function validarCamposRestaurante(campos) {
    for (const [nombre, valor, longitud] of [
        ['Nombre_Restaurante', campos.nombre, 50],
        ['Característica_Restaurante', campos.caracteristica, 150],
        ['Direccion_Restaurante', campos.direccion, 100],
        ['Foto_Restaurante', campos.foto, 255]
    ]) {
        if (typeof valor !== 'string' || !valor.trim()) return nombre + ' es obligatorio';
        if (valor.trim().length > longitud) return nombre + ' supera la longitud máxima (' + longitud + ')';
    }
 
    campos.nombre = campos.nombre.trim();
    campos.caracteristica = campos.caracteristica.trim();
    campos.direccion = campos.direccion.trim();
    campos.foto = campos.foto.trim();
    campos.tipo = typeof campos.tipo === 'string' ? campos.tipo.trim() : campos.tipo;
    campos.reservar = typeof campos.reservar === 'string' ? campos.reservar.trim() : campos.reservar;
 
    if (!TIPOS_RESTAURANTE.has(campos.tipo)) return 'Tipo_Restaurante no es válido';
    if (!MODALIDADES_RESERVA.has(campos.reservar)) {
        return 'Reservar_Restaurante debe ser Online, Presencial, Ambas o Ninguna';
    }
 
    for (const campo of ['precio_minimo', 'precio_maximo']) {
        const nombre = campo === 'precio_minimo' ? 'Precio_Min_Restaurante' : 'Precio_Max_Restaurante';
        if (campos[campo] == null || String(campos[campo]).trim() === '') return nombre + ' es obligatorio';
        campos[campo] = Number(String(campos[campo]).replace(',', '.'));
        if (!Number.isFinite(campos[campo]) || campos[campo] < 0 || campos[campo] > 999.99) {
            return nombre + ' debe estar entre 0 y 999.99';
        }
        campos[campo] = Number(campos[campo].toFixed(2));
    }
    if (campos.precio_maximo < campos.precio_minimo) {
        return 'Precio_Max_Restaurante no puede ser menor que Precio_Min_Restaurante';
    }
 
    campos.disponible = normalizarDisponibilidad(campos.disponible);
    if (campos.disponible === null) return 'Disponibilidad_Restaurante debe ser un valor booleano';
    campos.disponible_plato = normalizarDisponibilidad(campos.disponible_plato);
    if (campos.disponible_plato === null) return 'Disponible_Plato_Llevar debe ser un valor booleano';
 
    campos.id_usuario = Number(campos.id_usuario);
    if (!Number.isInteger(campos.id_usuario) || campos.id_usuario <= 0) {
        return 'IdUsuarios debe ser un identificador válido';
    }
    if (!(await existeRegistro('usuarios', 'IdUsuarios', campos.id_usuario))) {
        return 'El usuario indicado no existe';
    }
    return null;
}
 
function restauranteResponse(id, campos) {
    return {
        IdRestaurantes: id,
        Nombre_Restaurante: campos.nombre,
        Tipo_Restaurante: campos.tipo,
        Precio_Min_Restaurante: campos.precio_minimo,
        Precio_Max_Restaurante: campos.precio_maximo,
        Disponibilidad_Restaurante: campos.disponible,
        Característica_Restaurante: campos.caracteristica,
        Direccion_Restaurante: campos.direccion,
        Foto_Restaurante: campos.foto,
        Reservar_Restaurante: campos.reservar,
        Disponible_Plato_Llevar: campos.disponible_plato,
        IdUsuarios: campos.id_usuario
    };
}
 
restaurantes.get('/', async (req, res) => {
    try {
        const [filas] = await conexion.execute('SELECT * FROM restaurantes ORDER BY IdRestaurantes DESC');
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener los restaurantes');
    }
});
 
restaurantes.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await conexion.execute('SELECT * FROM restaurantes WHERE IdRestaurantes=?', [id]);
        if (!filas.length) return res.status(404).json({ error: 'Restaurante no encontrado' });
        res.json(filas[0]);
    } catch (error) {
        manejarError(error, res, 'obtener el restaurante');
    }
});
 
restaurantes.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposRestaurante(req.body || {});
        const error = await validarCamposRestaurante(campos);
        if (error) return res.status(400).json({ error });
        const [result] = await conexion.execute(
            'INSERT INTO restaurantes (Nombre_Restaurante, Tipo_Restaurante, Precio_Min_Restaurante, Precio_Max_Restaurante, Disponibilidad_Restaurante, Característica_Restaurante, Direccion_Restaurante, Foto_Restaurante, Reservar_Restaurante, Disponible_Plato_Llevar, IdUsuarios) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [campos.nombre, campos.tipo, campos.precio_minimo, campos.precio_maximo, campos.disponible, campos.caracteristica, campos.direccion, campos.foto, campos.reservar, campos.disponible_plato, campos.id_usuario]
        );
        res.status(201).json({ message: 'Restaurante creado correctamente', restaurante: restauranteResponse(result.insertId, campos) });
    } catch (error) {
        manejarError(error, res, 'crear el restaurante');
    }
});
 
restaurantes.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const campos = obtenerCamposRestaurante(req.body || {});
        const error = await validarCamposRestaurante(campos);
        if (error) return res.status(400).json({ error });
        const [result] = await conexion.execute(
            'UPDATE restaurantes SET Nombre_Restaurante=?, Tipo_Restaurante=?, Precio_Min_Restaurante=?, Precio_Max_Restaurante=?, Disponibilidad_Restaurante=?, Característica_Restaurante=?, Direccion_Restaurante=?, Foto_Restaurante=?, Reservar_Restaurante=?, Disponible_Plato_Llevar=?, IdUsuarios=? WHERE IdRestaurantes=?',
            [campos.nombre, campos.tipo, campos.precio_minimo, campos.precio_maximo, campos.disponible, campos.caracteristica, campos.direccion, campos.foto, campos.reservar, campos.disponible_plato, campos.id_usuario, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Restaurante no encontrado' });
        res.json({ message: 'Restaurante actualizado correctamente', restaurante: restauranteResponse(id, campos) });
    } catch (error) {
        manejarError(error, res, 'actualizar el restaurante');
    }
});
 
restaurantes.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [result] = await conexion.execute('DELETE FROM restaurantes WHERE IdRestaurantes=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Restaurante no encontrado' });
        res.json({ message: 'Restaurante eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el restaurante');
    }
});
 
app.use('/api/restaurantes', restaurantes);
 
app.get('/api/health', async (req, res) => {
    try {
        await conexion.query('SELECdT 1');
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
        console.log('Servidor ReFood corriendo en http://localhost:' + PORT);
    });
}

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));
app.get('/api-docs.json', (req, res) => res.json(swaggerDocs));