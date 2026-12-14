require("dotenv").config();

const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");
const bcrypt = require("bcrypt");
const swaggerUi = require('swagger-ui-express');
import swaggerUi from 'swagger-ui-express';

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.listen(PORT, () => console.log(`Servidor corriendo en http://localhost:${PORT}`));

app.get("/api/usuarios", async (req, res) => {
  try {
    const [filas] = await conexion.query("SELECT * FROM usuarios");
    res.json(filas);
  } catch (error) {
    res
      .status(500)
      .json({ mensaje: "Error al obtener los datos", error: error.message });
  }
});

app.get("/api/usuarios/:id", async (req, res) => {
  const id = Number(req.params.id);
 if (isNaN(id) || !Number.isInteger(id)) {
    return res
      .status(400)
      .json({
        mensaje: "EL ID proporcionado debe ser un número entero valido.",
      });
  }
  
  try {
    const [filas] = await conexion.query("SELECT * FROM usuarios WHERE idUsuarios=?", [id]);

    if(filas.length === 0){
        return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }
    res.json(filas[0]);
  } catch (error) {
    res
      .status(500)
      .json({ mensaje: "Error al obtener el usuario", error: error.message });
  }
});



app.delete("/api/usuarios/:id", async (req,res) => {
    const id = Number(req.params.id);
     if (isNaN(id) || !Number.isInteger(id)) {
    return res
      .status(400)
      .json({
        mensaje: "EL ID proporcionado debe ser un número entero valido.",
      });
  }

 try {
    const [resultado] = await conexion.query("DELETE FROM usuarios where idUsuarios = ?", [id]);

    if(resultado.affectedRows === 0){
        return res.status(404).json({mensaje: 'Usuario no encontrado para eliminar'});
    }
    res.json({mensaje: 'Usuario eliminado correctamente'});
  } catch (error) {
    res
      .status(500)
      .json({ mensaje: "Error al obtener el usuario", error: error.message });
  }
})


const router = express.Router();
const TIPOS_USUARIO = new Set([
    "Propietario",
    "Usuario",
    "Estudiante",
    "+60",
    "Dependiente"
]);
 
function obtenerCamposUsuario(body = {}) {
    const tipoUsuario = body.Tipo_Usuarios ?? body.tipo_usuario ?? body.type;
 
    return {
        nombre_usuario: body.Nombre_Usuarios ?? body.nombre_usuario ?? body.name,
        correo_usuario: body.Correo_Usuarios ?? body.correo_usuario ?? body.email,
        contrasena_usuario: body.Contrasena_Usuarios ?? body["Contraseña_Usuarios"] ?? body.contrasena_usuario ?? body.password,
        foto_usuario: body.Foto_Usuarios ?? body.foto_usuario ?? body.photo,
        tipo_usuario: tipoUsuario === "cliente" ? "Usuario" : tipoUsuario
    };
}
 
function validarCamposUsuario(campos) {
    const camposObligatorios = [
        ["nombre_usuario", "Nombre_Usuarios", 50],
        ["correo_usuario", "Correo_Usuarios", 50],
        ["contrasena_usuario", "Contrasena_Usuarios", 72],
        ["foto_usuario", "Foto_Usuarios", 45],
        ["tipo_usuario", "Tipo_Usuarios", null]
    ];
 
    for (const [campo, nombre, longitudMaxima] of camposObligatorios) {
        const valor = campos[campo];
        if (typeof valor !== "string" || !valor.trim()) {
            return `El campo ${nombre} es obligatorio`;
        }
 
        if (longitudMaxima !== null) {
            const longitud = campo === "contrasena_usuario"
                ? Buffer.byteLength(valor, "utf8")
                : valor.length;
            if (longitud > longitudMaxima) {
                return `${nombre} supera la longitud máxima permitida (${longitudMaxima})`;
            }
        }
    }
 
    if (!TIPOS_USUARIO.has(campos.tipo_usuario)) {
        return "Tipo_Usuarios debe ser Propietario, Usuario, Estudiante, +60 o Dependiente";
    }
 
    return null;
}
 
router.post("/", async (req, res) =>{
    try{
        const campos = obtenerCamposUsuario(req.body || {});
        const errorValidacion = validarCamposUsuario(campos);
 
        if (errorValidacion) {
            return res.status(400).json({ error: errorValidacion });
        }
 
        const { nombre_usuario, correo_usuario, contrasena_usuario, foto_usuario, tipo_usuario } = campos;
        const contrasenaHash = await bcrypt.hash(contrasena_usuario, 10);
        const [result] = await conexion.execute(
            "INSERT INTO usuarios (Nombre_Usuarios, Correo_Usuarios, Contraseña_Usuarios, Foto_Usuarios, Tipo_Usuarios, Registro_Usuarios) VALUES (?, ?, ?, ?, ?, DATE_FORMAT(NOW(), '%d/%m/%Y'))",
            [nombre_usuario, correo_usuario, contrasenaHash, foto_usuario, tipo_usuario]
        );
 
        return res.status(201).json({
            message: "Usuario creado correctamente",
            user:{
                id: result.insertId,
                nombre_usuario,
                correo_usuario,
                foto_usuario,
                tipo_usuario
            }
        });
    } catch (error){
        console.error(error);
 
        if(error.code === "ER_DUP_ENTRY"){
            return res.status(409).json({
                error: "Ya existe un usuario con ese email"
            });
        }
 
        return res.status(500).json({error: "Error interno del servidor"});
    }
});
 
router.put("/:id", async (req, res) =>{
    try{
        const id = Number(req.params.id);
 
        if(!Number.isInteger(id) || id <= 0){
            return res.status(400).json({ error: "El id no es válido" });
        }
 
        const campos = obtenerCamposUsuario(req.body || {});
        const errorValidacion = validarCamposUsuario(campos);
 
        if (errorValidacion) {
            return res.status(400).json({ error: errorValidacion });
        }
 
        const { nombre_usuario, correo_usuario, contrasena_usuario, foto_usuario, tipo_usuario } = campos;
        const contrasenaHash = await bcrypt.hash(contrasena_usuario, 10);
        const [result] = await conexion.execute(
            "UPDATE usuarios SET Nombre_Usuarios = ?, Correo_Usuarios = ?, Contraseña_Usuarios = ?, Foto_Usuarios = ?, Tipo_Usuarios = ? WHERE IdUsuarios = ?",
            [nombre_usuario, correo_usuario, contrasenaHash, foto_usuario, tipo_usuario, id]
        );
 
        if(result.affectedRows === 0){
            const [users] = await conexion.execute(
                "SELECT IdUsuarios FROM usuarios WHERE IdUsuarios = ?",
                [id]
            );
            if (users.length === 0) {
                return res.status(404).json({ error: "No se encontró el usuario" });
            }
        }
 
        return res.status(200).json({
            message: "Usuario actualizado correctamente",
            user: { id, nombre_usuario, correo_usuario, foto_usuario, tipo_usuario }
        });
    } catch (error){
        console.error(error);
 
        if(error.code === "ER_DUP_ENTRY"){
            return res.status(409).json({
                error: "Ese email ya está asociado a otro usuario"
            });
        }
 
        return res.status(500).json({ error: "Error interno del servidor" })
    }
})


// 3. Insertar usuario
    async function insertarUsuario() {
      const nuevoUsuario = {
        Nombre_Usuarios: document.getElementById('ins-nombre').value,
        Correo_Usuarios: document.getElementById('ins-correo').value,
        Contraseña_Usuarios: document.getElementById('ins-pass').value,
        Foto_Usuarios: document.getElementById('ins-foto').value, // <--- Añadido
        Tipo_Usuarios: document.getElementById('ins-tipo').value
      };

      const res = await fetch('/api/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nuevoUsuario)
      });
      const data = await res.json();

      mostrarMensaje(data.message || data.error, !res.ok);
      if (res.ok) cargarUsuarios();
    }

    // Autorrellenar campos cuando se elige usuario en el desplegable de Update
    function rellenarFormularioUpdate() {
      const id = Number(document.getElementById('upd-select').value);
      const usuario = listaUsuarios.find(u => u.IdUsuarios === id);
      if (!usuario) return;

      document.getElementById('upd-nombre').value = usuario.Nombre_Usuarios;
      document.getElementById('upd-correo').value = usuario.Correo_Usuarios;
      document.getElementById('upd-pass').value = ''; // Por seguridad la contraseña se deja limpia para que escribas la nueva o la actual
      document.getElementById('upd-foto').value = usuario.Foto_Usuarios || ''; // <--- Añadido
      document.getElementById('upd-tipo').value = usuario.Tipo_Usuarios;
    }

    // 4. Actualizar usuario
    async function actualizarUsuario() {
      const id = document.getElementById('upd-select').value;
      if (!id) return mostrarMensaje('Selecciona un usuario del desplegable', true);

      const datosActualizados = {
        Nombre_Usuarios: document.getElementById('upd-nombre').value,
        Correo_Usuarios: document.getElementById('upd-correo').value,
        Contraseña_Usuarios: document.getElementById('upd-pass').value,
        Foto_Usuarios: document.getElementById('upd-foto').value, // <--- Añadido
        Tipo_Usuarios: document.getElementById('upd-tipo').value
      };

      const res = await fetch(`/api/usuarios/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datosActualizados)
      });
      const data = await res.json();

      mostrarMensaje(data.message || data.error, !res.ok);
      if (res.ok) cargarUsuarios();
    }

app.use("/api/usuarios", router);

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));
app.get('/api-docs.json', (req, res) => res.json(swaggerDocs));