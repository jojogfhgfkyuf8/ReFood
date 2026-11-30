require("dotenv").config();

const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
const conexion = require("./db");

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