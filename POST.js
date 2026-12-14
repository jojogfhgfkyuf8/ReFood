const http = require('http');
const fs = require('fs');
const mysql = require('mysql2/promise');
const path = require('path');
const querystring = require('querystring');
const bcrypt = require('bcryptjs');
const swaggerDocs = require('./swagger-spec');
const swaggerUi = require('swagger-ui-express');
import swaggerUi from 'swagger-ui-express';

const PORT = Number(process.env.PORT) || 3000;
const BODY_LIMIT = 100 * 1024;
const swaggerUiDirectory = path.dirname(require.resolve('swagger-ui-dist/package.json'));

const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3307,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'refood',
    waitForConnections: true,
    connectionLimit: 10
});

function normalizarRuta(routePath) {
    const normalized = routePath.replace(/\/+$/, '');
    return normalized || '/';
}

function crearRouter() {
    const routes = [];
    const router = {
        routes,
        get(routePath, handler) {
            routes.push({ method: 'GET', path: normalizarRuta(routePath), handler });
        },
        post(routePath, handler) {
            routes.push({ method: 'POST', path: normalizarRuta(routePath), handler });
        },
        put(routePath, handler) {
            routes.push({ method: 'PUT', path: normalizarRuta(routePath), handler });
        },
        delete(routePath, handler) {
            routes.push({ method: 'DELETE', path: normalizarRuta(routePath), handler });
        },
        mount(prefix, childRouter) {
            const basePath = normalizarRuta(prefix);
            for (const route of childRouter.routes) {
                const routePath = route.path === '/' ? '' : route.path;
                routes.push({ ...route, path: normalizarRuta(`${basePath}${routePath}`) });
            }
        }
    };
    return router;
}

const app = crearRouter();

function crearErrorHttp(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function leerCuerpo(req) {
    const contentType = String(req.headers['content-type'] || '')
        .split(';', 1)[0]
        .trim()
        .toLowerCase();
    const isJson = contentType === 'application/json' || contentType.endsWith('+json');
    const isForm = contentType === 'application/x-www-form-urlencoded';
    if (!isJson && !isForm) {
        req.resume();
        return undefined;
    }

    const chunks = [];
    let length = 0;
    let tooLarge = false;
    for await (const chunk of req) {
        length += chunk.length;
        if (length > BODY_LIMIT) {
            tooLarge = true;
            chunks.length = 0;
        } else if (!tooLarge) {
            chunks.push(chunk);
        }
    }

    if (tooLarge) throw crearErrorHttp(413, 'El cuerpo de la solicitud supera el límite permitido');
    if (!length) return undefined;

    const rawBody = Buffer.concat(chunks).toString('utf8');
    if (isForm) return querystring.parse(rawBody);

    let body;
    try {
        body = JSON.parse(rawBody);
    } catch {
        throw crearErrorHttp(400, 'El cuerpo JSON no es válido');
    }
    if (body === null || typeof body !== 'object') {
        throw crearErrorHttp(400, 'El cuerpo JSON debe ser un objeto o una lista');
    }
    return body;
}

function buscarRuta(method, pathname) {
    const requestParts = normalizarRuta(pathname).split('/').filter(Boolean);
    const effectiveMethod = method === 'HEAD' ? 'GET' : method;

    for (const route of app.routes) {
        if (route.method !== effectiveMethod) continue;
        const routeParts = route.path.split('/').filter(Boolean);
        if (routeParts.length !== requestParts.length) continue;

        const params = {};
        let matches = true;
        for (let index = 0; index < routeParts.length; index += 1) {
            const routePart = routeParts[index];
            let requestPart;
            try {
                requestPart = decodeURIComponent(requestParts[index]);
            } catch {
                return { invalidPath: true };
            }

            if (routePart.startsWith(':')) {
                params[routePart.slice(1)] = requestPart;
            } else if (routePart !== requestPart) {
                matches = false;
                break;
            }
        }
        if (matches) return { route, params };
    }
    return null;
}

const MIME_TYPES = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};

function sendJson(req, res, status, body) {
    const payload = JSON.stringify(body);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', Buffer.byteLength(payload));
    res.end(req.method === 'HEAD' ? undefined : payload);
}

function sendHtml(req, res, status, html) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Length', Buffer.byteLength(html));
    res.end(req.method === 'HEAD' ? undefined : html);
}

async function servirArchivo(req, res, root, requestPath) {
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(requestPath);
    } catch {
        return false;
    }

    const relativePath = decodedPath.replace(/^[/\\]+/, '');
    let filePath = path.resolve(root, relativePath);
    const relativeToRoot = path.relative(root, filePath);
    if (relativeToRoot === '..' || relativeToRoot.startsWith(`..${path.sep}`) || path.isAbsolute(relativeToRoot)) {
        return false;
    }

    let stat;
    try {
        stat = await fs.promises.stat(filePath);
        if (stat.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
            stat = await fs.promises.stat(filePath);
        }
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
        throw error;
    }
    if (!stat.isFile()) return false;

    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Content-Length', stat.size);
    if (req.method === 'HEAD') {
        res.end();
        return true;
    }

    await new Promise((resolve, reject) => {
        const stream = fs.createReadStream(filePath);
        stream.once('error', reject);
        res.once('finish', resolve);
        stream.pipe(res);
    });
    return true;
}

const swaggerUiHtml = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>API ReFood - Swagger UI</title>
  <link rel="stylesheet" href="/api-docs/swagger-ui.css">
  <link rel="stylesheet" href="/api-docs/index.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="/api-docs/swagger-ui-bundle.js"></script>
  <script src="/api-docs/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: "/api-docs.json",
        dom_id: "#swagger-ui",
        deepLinking: true,
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        plugins: [SwaggerUIBundle.plugins.DownloadUrl],
        layout: "StandaloneLayout"
      });
    };
  </script>
</body>
</html>`;

app.get('/api-docs.json', (req, res) => res.json(swaggerDocs));
app.get('/api-docs', (req, res) => sendHtml(req, res, 200, swaggerUiHtml));

async function handleHttpRequest(req, res) {
    res.status = (status) => {
        res.statusCode = status;
        return res;
    };
    res.json = (body) => {
        sendJson(req, res, res.statusCode || 200, body);
        return res;
    };

    let pathname;
    try {
        pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
        sendJson(req, res, 400, { error: 'La URL de la solicitud no es válida' });
        return;
    }

    try {
        if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/api-docs/')) {
            const assetPath = pathname.slice('/api-docs'.length);
            if (await servirArchivo(req, res, swaggerUiDirectory, assetPath)) return;
            sendJson(req, res, 404, { error: 'Recurso de Swagger no encontrado' });
            return;
        }

        req.body = await leerCuerpo(req);
        const match = buscarRuta(req.method, pathname);
        if (match && match.invalidPath) {
            sendJson(req, res, 400, { error: 'La ruta contiene caracteres no válidos' });
            return;
        }
        if (match) {
            req.params = match.params;
            await match.route.handler(req, res);
            if (!res.writableEnded) res.end();
            return;
        }

        if (req.method === 'GET' || req.method === 'HEAD') {
            const publicDirectory = path.join(__dirname, 'public');
            if (await servirArchivo(req, res, publicDirectory, pathname)) return;
            if (await servirArchivo(req, res, __dirname, pathname)) return;
        }

        sendJson(req, res, 404, { error: 'Ruta no encontrada' });
    } catch (error) {
        console.error('Error al procesar la solicitud:', error);
        if (res.headersSent) {
            res.destroy(error);
            return;
        }
        const status = Number.isInteger(error.status) ? error.status : 500;
        sendJson(req, res, status, {
            error: status < 500 ? error.message : 'Error interno del servidor'
        });
    }
}

function validarId(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function manejarError(error, res, operacion) {
    console.error(`Error al ${operacion}:`, error);

    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Ya existe un registro con esos datos' });
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2' || error.code === 'ER_NO_REFERENCED_ROW') {
        return res.status(400).json({ error: 'Uno de los registros relacionados no existe' });
    }
    if (error.code === 'ECONNREFUSED' || error.code === 'PROTOCOL_CONNECTION_LOST') {
        return res.status(503).json({ error: 'La base de datos no está disponible' });
    }
    if (error.code === 'ER_BAD_FIELD_ERROR') {
        return res.status(500).json({ error: 'La estructura de la base de datos no coincide con la API' });
    }
    return res.status(500).json({ error: 'Error interno del servidor' });
}

async function obtenerColumnaId(tabla, alternativa) {
    const [filas] = await pool.execute(`
        SELECT COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND COLUMN_KEY = 'PRI'
        LIMIT 1
    `, [tabla]);
    return filas[0]?.COLUMN_NAME || alternativa;
}

async function existeRegistro(tabla, columna, id) {
    const [filas] = await pool.execute(
        `SELECT \`${columna}\` FROM \`${tabla}\` WHERE \`${columna}\` = ? LIMIT 1`,
        [id]
    );
    return filas.length > 0;
}

const platosRouter = crearRouter();

function obtenerCamposPlato(body = {}) {
    return {
        nombre: body.Nombre_Plato ?? body.Nombre_Platos ?? body.nombre_plato ?? body.name,
        descripcion: body.Descripcion_Plato ?? body.Descripcion_Platos ?? body.descripcion_plato ?? body.description,
        precio: body.Precio_Plato ?? body.Precio_Platos ?? body.precio_plato ?? body.price,
        disponible: body.Disponible_Plato ?? body.disponible ?? true,
        imagen: body.Imagen_Plato ?? body.Foto_Platos ?? body.foto_plato ?? body.photo,
        id_restaurante: body.IdRestaurantes ?? body.id_restaurante ?? null
    };
}

function validarCamposPlato(campos) {
    for (const [nombre, valor, longitud] of [
        ['nombre', campos.nombre, 50],
        ['imagen', campos.imagen, 255]
    ]) {
        if (typeof valor !== 'string' || !valor.trim()) {
            return `El campo ${nombre} es obligatorio`;
        }
        if (valor.trim().length > longitud) {
            return `El campo ${nombre} supera la longitud máxima (${longitud})`;
        }
    }

    if (campos.descripcion !== null && campos.descripcion !== undefined &&
        String(campos.descripcion).length > 200) {
        return 'La descripción supera la longitud máxima (200)';
    }

    const precio = Number(String(campos.precio).replace(',', '.'));
    if (!Number.isFinite(precio) || precio < 0 || precio > 999.99) {
        return 'El precio debe estar entre 0 y 999.99';
    }

    campos.nombre = campos.nombre.trim();
    campos.descripcion = campos.descripcion == null ? '' : String(campos.descripcion).trim();
    campos.imagen = campos.imagen.trim();
    campos.precio = precio;
    campos.disponible = typeof campos.disponible === 'string'
        ? ['1', 'true', 'si', 'sí', 'activo'].includes(campos.disponible.toLowerCase()) ? 1 : 0
        : campos.disponible ? 1 : 0;

    if (campos.id_restaurante === '' || campos.id_restaurante == null) {
        campos.id_restaurante = null;
    } else {
        campos.id_restaurante = Number(campos.id_restaurante);
        if (!Number.isInteger(campos.id_restaurante) || campos.id_restaurante <= 0) {
            return 'IdRestaurantes no es válido';
        }
    }

    return null;
}

platosRouter.get('/', async (req, res) => {
    try {
        const [filas] = await pool.execute('SELECT * FROM platos');
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener los platos');
    }
});

platosRouter.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });

    try {
        const idColumn = await obtenerColumnaId('platos', 'IdPlato');
        const [filas] = await pool.execute(`SELECT * FROM platos WHERE \`${idColumn}\` = ?`, [id]);
        if (!filas.length) return res.status(404).json({ error: 'Plato no encontrado' });
        res.json(filas[0]);
    } catch (error) {
        manejarError(error, res, 'obtener el plato');
    }
});

platosRouter.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposPlato(req.body || {});
        const error = validarCamposPlato(campos);
        if (error) return res.status(400).json({ error });

        const [result] = await pool.execute(
            'INSERT INTO platos (Nombre_Plato, Descripcion_Plato, Precio_Plato, Disponible_Plato, Imagen_Plato, IdRestaurantes) VALUES (?, ?, ?, ?, ?, ?)',
            [campos.nombre, campos.descripcion, campos.precio, campos.disponible, campos.imagen, campos.id_restaurante]
        );
        res.status(201).json({
            message: 'Plato creado correctamente',
            plato: { id: result.insertId, ...campos }
        });
    } catch (error) {
        manejarError(error, res, 'crear el plato');
    }
});

platosRouter.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });

    try {
        const campos = obtenerCamposPlato(req.body || {});
        const error = validarCamposPlato(campos);
        if (error) return res.status(400).json({ error });

        const idColumn = await obtenerColumnaId('platos', 'IdPlato');
        const [result] = await pool.execute(
            `UPDATE platos SET Nombre_Plato=?, Descripcion_Plato=?, Precio_Plato=?, Disponible_Plato=?, Imagen_Plato=?, IdRestaurantes=? WHERE \`${idColumn}\`=?`,
            [campos.nombre, campos.descripcion, campos.precio, campos.disponible, campos.imagen, campos.id_restaurante, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Plato no encontrado' });
        res.json({ message: 'Plato actualizado correctamente', plato: { id, ...campos } });
    } catch (error) {
        manejarError(error, res, 'actualizar el plato');
    }
});

platosRouter.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });

    try {
        const idColumn = await obtenerColumnaId('platos', 'IdPlato');
        const [result] = await pool.execute(`DELETE FROM platos WHERE \`${idColumn}\`=?`, [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Plato no encontrado' });
        res.json({ message: 'Plato eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el plato');
    }
});

app.mount('/api/platos', platosRouter);

const usuariosRouter = crearRouter();
const TIPOS_USUARIO = new Set(['Propietario', 'Usuario', 'Estudiante', 'Mayor', 'Dependiente']);

function obtenerCamposUsuario(body = {}) {
    const tipo = body.Tipo_Usuarios ?? body.tipo_usuario ?? body.type ?? 'Usuario';
    return {
        nombre: body.Nombre_Usuarios ?? body.nombre_usuario ?? body.name,
        correo: body.Correo_Usuarios ?? body.correo_usuario ?? body.email,
        password: body.Contrasena_Usuarios ?? body['Contraseña_Usuarios'] ?? body.contrasena_usuario ?? body.password,
        foto: body.Foto_Usuarios ?? body.foto_usuario ?? body.photo ?? null,
        tipo: tipo === 'cliente' ? 'Usuario' : tipo,
        registro: body.Registro_Usuarios ?? body.registro_usuario ?? new Date().toISOString()
    };
}

function validarCamposUsuario(campos, requierePassword = true) {
    if (typeof campos.nombre !== 'string' || !campos.nombre.trim() || campos.nombre.trim().length > 50) {
        return 'Nombre_Usuarios no es válido';
    }
    if (typeof campos.correo !== 'string' || !campos.correo.trim() || campos.correo.trim().length > 50 ||
        !/^.+@.+\..+$/.test(campos.correo)) {
        return 'Correo_Usuarios no es válido';
    }
    if (requierePassword && (typeof campos.password !== 'string' || !campos.password)) {
        return 'Contraseña_Usuarios es obligatoria';
    }
    if (campos.password && Buffer.byteLength(campos.password, 'utf8') > 72) {
        return 'Contraseña_Usuarios supera la longitud máxima';
    }
    if (!TIPOS_USUARIO.has(campos.tipo)) {
        return 'Tipo_Usuarios no es válido';
    }
    if (campos.foto && String(campos.foto).length > 45) {
        return 'Foto_Usuarios supera la longitud máxima';
    }
    return null;
}

usuariosRouter.get('/', async (req, res) => {
    try {
        const [filas] = await pool.execute(
            'SELECT IdUsuarios, Nombre_Usuarios, Correo_Usuarios, Foto_Usuarios, Tipo_Usuarios, Registro_Usuarios FROM usuarios'
        );
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener los usuarios');
    }
});

usuariosRouter.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await pool.execute(
            'SELECT IdUsuarios, Nombre_Usuarios, Correo_Usuarios, Foto_Usuarios, Tipo_Usuarios, Registro_Usuarios FROM usuarios WHERE IdUsuarios=?',
            [id]
        );
        if (!filas.length) return res.status(404).json({ error: 'Usuario no encontrado' });
        res.json(filas[0]);
    } catch (error) {
        manejarError(error, res, 'obtener el usuario');
    }
});

usuariosRouter.post('/', async (req, res) => {
    try {
        const campos = obtenerCamposUsuario(req.body || {});
        const error = validarCamposUsuario(campos);
        if (error) return res.status(400).json({ error });
        const hash = await bcrypt.hash(campos.password, 10);
        const [result] = await pool.execute(
            'INSERT INTO usuarios (Nombre_Usuarios, Correo_Usuarios, Contraseña_Usuarios, Foto_Usuarios, Tipo_Usuarios, Registro_Usuarios) VALUES (?, ?, ?, ?, ?, ?)',
            [campos.nombre.trim(), campos.correo.trim(), hash, campos.foto, campos.tipo, String(campos.registro).slice(0, 45)]
        );
        res.status(201).json({
            message: 'Usuario creado correctamente',
            usuario: { id: result.insertId, nombre: campos.nombre.trim(), correo: campos.correo.trim(), tipo: campos.tipo }
        });
    } catch (error) {
        manejarError(error, res, 'crear el usuario');
    }
});

usuariosRouter.put('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const campos = obtenerCamposUsuario(req.body || {});
        const error = validarCamposUsuario(campos, Boolean(campos.password));
        if (error) return res.status(400).json({ error });

        let result;
        if (campos.password) {
            const hash = await bcrypt.hash(campos.password, 10);
            [result] = await pool.execute(
                'UPDATE usuarios SET Nombre_Usuarios=?, Correo_Usuarios=?, Contraseña_Usuarios=?, Foto_Usuarios=?, Tipo_Usuarios=? WHERE IdUsuarios=?',
                [campos.nombre.trim(), campos.correo.trim(), hash, campos.foto, campos.tipo, id]
            );
        } else {
            [result] = await pool.execute(
                'UPDATE usuarios SET Nombre_Usuarios=?, Correo_Usuarios=?, Foto_Usuarios=?, Tipo_Usuarios=? WHERE IdUsuarios=?',
                [campos.nombre.trim(), campos.correo.trim(), campos.foto, campos.tipo, id]
            );
        }
        if (!result.affectedRows) return res.status(404).json({ error: 'Usuario no encontrado' });
        res.json({ message: 'Usuario actualizado correctamente', usuario: { id, nombre: campos.nombre, correo: campos.correo, tipo: campos.tipo } });
    } catch (error) {
        manejarError(error, res, 'actualizar el usuario');
    }
});

usuariosRouter.delete('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [result] = await pool.execute('DELETE FROM usuarios WHERE IdUsuarios=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Usuario no encontrado' });
        res.json({ message: 'Usuario eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el usuario');
    }
});

app.mount('/api/usuarios', usuariosRouter);


const pedidosRouter = crearRouter();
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
        const [filas] = await pool.execute(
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
        const [filas] = await pool.execute(`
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
        const [filas] = await pool.execute(`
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
 
        const [result] = await pool.execute(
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
 
        const [result] = await pool.execute(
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
        const [result] = await pool.execute('DELETE FROM pedidos WHERE IdPedido=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Pedido no encontrado' });
        res.json({ message: 'Pedido eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el pedido');
    }
});
 
app.mount('/api/pedidos', pedidosRouter);

const reservasRouter = crearRouter();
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
        const [filas] = await pool.execute('SELECT * FROM reservas ORDER BY IdReserva DESC');
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener las reservas');
    }
});

reservasRouter.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await pool.execute('SELECT * FROM reservas WHERE IdReserva=?', [id]);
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

        const [result] = await pool.execute(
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

        const [result] = await pool.execute(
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
        const [result] = await pool.execute('DELETE FROM reservas WHERE IdReserva=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Reserva no encontrada' });
        res.json({ message: 'Reserva eliminada correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar la reserva');
    }
});

app.mount('/api/reservas', reservasRouter);

const detallesPedidosRouter = crearRouter();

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
        const [filas] = await pool.execute('SELECT * FROM pedidos_detalles WHERE IdDetalle=?', [id]);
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
            'UPDATE pedidos_detalles SET Cantidad_Pedido=?, IdPedido=? WHERE IdDetalle=?',
            [campos.cantidad, campos.id_pedido, id]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        res.json({
            message: 'Detalle de pedido actualizado correctamente',
            detalle: {
                IdDetalle: id,
                Cantidad_Pedido: campos.cantidad,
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
        const [result] = await pool.execute('DELETE FROM pedidos_detalles WHERE IdDetalle=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Detalle de pedido no encontrado' });
        res.json({ message: 'Detalle de pedido eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el detalle de pedido');
    }
});

app.mount('/api/detalles_pedidos', detallesPedidosRouter);
 
const restaurantes = crearRouter();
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
        const [filas] = await pool.execute('SELECT * FROM restaurantes ORDER BY IdRestaurantes DESC');
        res.json(filas);
    } catch (error) {
        manejarError(error, res, 'obtener los restaurantes');
    }
});

restaurantes.get('/:id', async (req, res) => {
    const id = validarId(req.params.id);
    if (!id) return res.status(400).json({ error: 'El id no es válido' });
    try {
        const [filas] = await pool.execute('SELECT * FROM restaurantes WHERE IdRestaurantes=?', [id]);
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
        const [result] = await pool.execute(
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
        const [result] = await pool.execute(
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
        const [result] = await pool.execute('DELETE FROM restaurantes WHERE IdRestaurantes=?', [id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'Restaurante no encontrado' });
        res.json({ message: 'Restaurante eliminado correctamente' });
    } catch (error) {
        manejarError(error, res, 'eliminar el restaurante');
    }
});

app.mount('/api/restaurantes', restaurantes);

app.get('/api/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
        res.status(503).json({ status: 'error', database: 'disconnected' });
    }
});

const server = http.createServer((req, res) => {
    handleHttpRequest(req, res).catch((error) => {
        console.error('Error inesperado en el servidor:', error);
        if (res.headersSent) {
            res.destroy(error);
            return;
        }
        sendJson(req, res, 500, { error: 'Error interno del servidor' });
    });
});

if (require.main === module) {
    server.listen(PORT, () => {
        console.log('Servidor ReFood corriendo en http://localhost:' + PORT);
    });
}

module.exports = server;
