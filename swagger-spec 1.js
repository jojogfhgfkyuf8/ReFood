const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const errorRef = (name) => ({ $ref: `#/components/responses/${name}` });
const string = (description) => ({ type: 'string', description });
const integer = (description, minimum = 1) => ({ type: 'integer', minimum, description });
const price = (description) => ({ type: 'number', minimum: 0, maximum: 999.99, description });

const schemas = {
    ApiError: {
        type: 'object',
        required: ['error'],
        properties: { error: string('Descripción del error') }
    },
    MessageResponse: {
        type: 'object',
        required: ['message'],
        properties: { message: string('Resultado de la operación') }
    },
    Plato: {
        type: 'object',
        properties: {
            IdPlato: integer('Identificador del plato'),
            Nombre_Plato: string('Nombre del plato'),
            Descripcion_Plato: string('Descripción del plato'),
            Precio_Plato: price('Precio del plato'),
            Disponible_Plato: { type: 'integer', enum: [0, 1] },
            Imagen_Plato: string('Nombre o URL de la imagen'),
            IdRestaurantes: { type: 'integer', nullable: true }
        },
        additionalProperties: true
    },
    PlatoInput: {
        type: 'object',
        required: ['Nombre_Plato', 'Precio_Plato', 'Imagen_Plato'],
        properties: {
            Nombre_Plato: { ...string('Máximo 50 caracteres'), maxLength: 50 },
            Descripcion_Plato: { ...string('Máximo 200 caracteres; opcional'), maxLength: 200 },
            Precio_Plato: price('Entre 0 y 999.99'),
            Disponible_Plato: { type: 'integer', enum: [0, 1], default: 1 },
            Imagen_Plato: { ...string('Nombre o URL; máximo 255 caracteres'), maxLength: 255 },
            IdRestaurantes: { type: 'integer', nullable: true, minimum: 1 }
        }
    },
    Usuario: {
        type: 'object',
        properties: {
            IdUsuarios: integer('Identificador del usuario'),
            Nombre_Usuarios: string('Nombre'),
            Correo_Usuarios: { type: 'string', format: 'email' },
            Foto_Usuarios: string('Foto de perfil'),
            Tipo_Usuarios: string('Tipo de usuario'),
            Registro_Usuarios: string('Fecha de registro')
        },
        description: 'La contraseña nunca se devuelve en las respuestas.',
        additionalProperties: true
    },
    UsuarioCreate: {
        type: 'object',
        required: ['Nombre_Usuarios', 'Correo_Usuarios', 'Contrasena_Usuarios'],
        properties: {
            Nombre_Usuarios: { ...string('Máximo 50 caracteres'), maxLength: 50 },
            Correo_Usuarios: { type: 'string', format: 'email', maxLength: 50 },
            Contrasena_Usuarios: { type: 'string', format: 'password', maxLength: 72 },
            Foto_Usuarios: { ...string('Opcional; máximo 45 caracteres'), maxLength: 45, nullable: true },
            Tipo_Usuarios: {
                type: 'string',
                enum: ['Propietario', 'Usuario', 'Estudiante', 'Mayor', 'Dependiente'],
                default: 'Usuario'
            },
            Registro_Usuarios: string('Opcional; si se omite se asigna la fecha actual')
        }
    },
    UsuarioUpdate: {
        type: 'object',
        required: ['Nombre_Usuarios', 'Correo_Usuarios'],
        properties: {
            Nombre_Usuarios: { ...string('Máximo 50 caracteres'), maxLength: 50 },
            Correo_Usuarios: { type: 'string', format: 'email', maxLength: 50 },
            Contrasena_Usuarios: { type: 'string', format: 'password', maxLength: 72, description: 'Opcional; si se omite, conserva la contraseña actual.' },
            Foto_Usuarios: { ...string('Opcional; máximo 45 caracteres'), maxLength: 45, nullable: true },
            Tipo_Usuarios: {
                type: 'string',
                enum: ['Propietario', 'Usuario', 'Estudiante', 'Mayor', 'Dependiente'],
                default: 'Usuario'
            }
        }
    },
    Pedido: {
        type: 'object',
        properties: {
            IdPedido: integer('Identificador del pedido'),
            Fecha_Pedido: string('Fecha del pedido'),
            Estado_Pedido: { type: 'string', enum: ['Correcto', 'Pendiente', 'Denegado'] },
            Numero_Objetos_Pedido: integer('Cantidad de unidades'),
            Total_Pedido: price('Total del pedido'),
            IdUsuarios: integer('Usuario asociado'),
            IdPlato: integer('Plato asociado')
        },
        additionalProperties: true
    },
    PedidoInput: {
        type: 'object',
        required: ['Numero_Objetos_Pedido', 'IdUsuarios', 'IdPlato'],
        properties: {
            Fecha_Pedido: string('Opcional; si se omite se usa la fecha actual'),
            Estado_Pedido: { type: 'string', enum: ['Correcto', 'Pendiente', 'Denegado'], default: 'Pendiente' },
            Numero_Objetos_Pedido: integer('Número de unidades'),
            Total_Pedido: price('Opcional; si se omite se calcula usando el precio del plato'),
            IdUsuarios: integer('Debe existir'),
            IdPlato: integer('Debe existir')
        }
    },
    Reserva: {
        type: 'object',
        properties: {
            IdReserva: integer('Identificador de la reserva'),
            Fecha_Reserva: { type: 'string', format: 'date' },
            Numero_Personas: integer('Número de personas'),
            Estado_Reserva: { type: 'string', enum: ['Confirmada', 'Pendiente', 'Cancelada', 'Denegada'] },
            IdUsuarios: integer('Usuario asociado'),
            IdRestaurantes: integer('Restaurante asociado')
        },
        additionalProperties: true
    },
    ReservaInput: {
        type: 'object',
        required: ['Fecha_Reserva', 'Numero_Personas', 'IdUsuarios', 'IdRestaurantes'],
        properties: {
            Fecha_Reserva: { type: 'string', format: 'date', description: 'Formato AAAA-MM-DD' },
            Numero_Personas: integer('Debe ser mayor que cero'),
            Estado_Reserva: { type: 'string', enum: ['Confirmada', 'Pendiente', 'Cancelada', 'Denegada'], default: 'Pendiente' },
            IdUsuarios: integer('Debe existir'),
            IdRestaurantes: integer('Debe existir')
        }
    },
    PedidoDetalle: {
        type: 'object',
        required: ['IdDetalle', 'Cantidad_Pedido', 'IdPedido'],
        properties: {
            IdDetalle: integer('Identificador del detalle'),
            Cantidad_Pedido: integer('Cantidad de unidades'),
            IdPedido: integer('Pedido asociado')
        }
    },
    PedidoDetalleInput: {
        type: 'object',
        required: ['Cantidad_Pedido', 'IdPedido'],
        properties: {
            Cantidad_Pedido: integer('Debe ser un entero positivo'),
            IdPedido: integer('Debe corresponder a un pedido existente')
        }
    },
    Restaurante: {
        type: 'object',
        properties: {
            IdRestaurantes: integer('Identificador del restaurante'),
            Nombre_Restaurante: string('Nombre'),
            Tipo_Restaurante: string('Tipo de restaurante'),
            Precio_Min_Restaurante: price('Precio mínimo'),
            Precio_Max_Restaurante: price('Precio máximo'),
            Disponibilidad_Restaurante: { type: 'integer', enum: [0, 1] },
            'Característica_Restaurante': string('Características del restaurante'),
            Direccion_Restaurante: string('Dirección'),
            Foto_Restaurante: string('Nombre o URL de la foto'),
            Reservar_Restaurante: { type: 'string', enum: ['Online', 'Presencial', 'Ambas', 'Ninguna'] },
            Disponible_Plato_Llevar: { type: 'integer', enum: [0, 1] },
            IdUsuarios: integer('Usuario propietario')
        }
    },
    RestauranteInput: {
        type: 'object',
        required: [
            'Nombre_Restaurante', 'Tipo_Restaurante', 'Precio_Min_Restaurante',
            'Precio_Max_Restaurante', 'Disponibilidad_Restaurante',
            'Característica_Restaurante', 'Direccion_Restaurante', 'Foto_Restaurante',
            'Reservar_Restaurante', 'Disponible_Plato_Llevar', 'IdUsuarios'
        ],
        properties: {
            Nombre_Restaurante: { ...string('Máximo 50 caracteres'), maxLength: 50 },
            Tipo_Restaurante: {
                type: 'string',
                enum: [
                    'Alta cocina', 'Familiar', 'Bufet', 'Comida rápida', 'Temático',
                    'De autor', 'Fusión', 'Vegetariano', 'Tradicional', 'Asiático',
                    'Saludable', 'Sostenible', 'Latinoamericana', 'Europea',
                    'Oriente Medio', 'Africana', 'Norteamericana'
                ]
            },
            Precio_Min_Restaurante: price('Mínimo 0; máximo 999.99'),
            Precio_Max_Restaurante: price('Debe ser igual o mayor que el precio mínimo'),
            Disponibilidad_Restaurante: { type: 'integer', enum: [0, 1] },
            'Característica_Restaurante': { ...string('Máximo 150 caracteres'), maxLength: 150 },
            Direccion_Restaurante: { ...string('Máximo 100 caracteres'), maxLength: 100 },
            Foto_Restaurante: { ...string('Máximo 255 caracteres'), maxLength: 255 },
            Reservar_Restaurante: { type: 'string', enum: ['Online', 'Presencial', 'Ambas', 'Ninguna'] },
            Disponible_Plato_Llevar: { type: 'integer', enum: [0, 1] },
            IdUsuarios: integer('Debe corresponder a un usuario existente')
        }
    },
    Health: {
        type: 'object',
        properties: {
            status: { type: 'string', enum: ['ok', 'error'] },
            database: { type: 'string', enum: ['connected', 'disconnected'] }
        }
    }
};

function response(description, schema) {
    return {
        description,
        content: { 'application/json': { schema } }
    };
}

const responses = {
    badRequest: response('Datos inválidos, identificador incorrecto o referencia relacionada inexistente.', ref('ApiError')),
    notFound: response('No se encontró el recurso solicitado.', ref('ApiError')),
    conflict: response('Ya existe un registro con esos datos.', ref('ApiError')),
    internalError: response('Error interno o estructura de base de datos incompatible.', ref('ApiError')),
    unavailable: response('La base de datos no está disponible.', ref('ApiError'))
};

const components = { schemas, responses: {
    BadRequest: responses.badRequest,
    NotFound: responses.notFound,
    Conflict: responses.conflict,
    InternalError: responses.internalError,
    DatabaseUnavailable: responses.unavailable
}, parameters: {
    Id: {
        name: 'id',
        in: 'path',
        required: true,
        description: 'Identificador entero positivo del recurso.',
        schema: integer('Identificador')
    }
} };

function createMutationSchema(name, property, dataSchema) {
    schemas[name] = {
        type: 'object',
        required: ['message', property],
        properties: {
            message: string('Resultado de la operación'),
            [property]: dataSchema
        }
    };
}

const mutationData = {
    Plato: {
        type: 'object',
        properties: {
            id: integer('Identificador creado'),
            nombre: string('Nombre'),
            descripcion: string('Descripción'),
            precio: price('Precio'),
            disponible: { type: 'integer', enum: [0, 1] },
            imagen: string('Imagen'),
            id_restaurante: { type: 'integer', nullable: true }
        }
    },
    Usuario: {
        type: 'object',
        properties: {
            id: integer('Identificador creado'),
            nombre: string('Nombre'),
            correo: { type: 'string', format: 'email' },
            tipo: string('Tipo')
        }
    },
    Pedido: {
        type: 'object',
        properties: {
            id: integer('Identificador creado'),
            fecha: string('Fecha'),
            estado: string('Estado'),
            numero: integer('Cantidad'),
            total: price('Total'),
            id_usuario: integer('Usuario'),
            id_plato: integer('Plato')
        }
    },
    Reserva: ref('Reserva'),
    PedidoDetalle: ref('PedidoDetalle'),
    Restaurante: ref('Restaurante')
};

for (const [name, property] of [
    ['Plato', 'plato'],
    ['Usuario', 'usuario'],
    ['Pedido', 'pedido'],
    ['Reserva', 'reserva'],
    ['PedidoDetalle', 'detalle'],
    ['Restaurante', 'restaurante']
]) {
    createMutationSchema(`${name}Mutation`, property, mutationData[name]);
}

function requestBody(schemaName) {
    return {
        required: true,
        content: {
            'application/json': {
                schema: ref(schemaName)
            }
        }
    };
}

function commonErrors(includeConflict = false) {
    return {
        400: errorRef('BadRequest'),
        404: errorRef('NotFound'),
        ...(includeConflict ? { 409: errorRef('Conflict') } : {}),
        500: errorRef('InternalError'),
        503: errorRef('DatabaseUnavailable')
    };
}

function addCrud({ path, tag, singular, plural, model, input, updateInput = input, mutation, notes = '' }) {
    const operationPrefix = tag.replace(/[^A-Za-z0-9]/g, '');
    const collectionPath = {
        get: {
            tags: [tag],
            summary: `Listar ${plural}`,
            description: `Devuelve todos los registros de ${plural}. ${notes}`.trim(),
            operationId: `list${operationPrefix}`,
            responses: {
                200: response(`Lista de ${plural}.`, { type: 'array', items: ref(model) }),
                500: errorRef('InternalError'),
                503: errorRef('DatabaseUnavailable')
            }
        },
        post: {
            tags: [tag],
            summary: `Crear ${singular}`,
            description: `Valida los datos y crea ${singular}. ${notes}`.trim(),
            operationId: `create${operationPrefix}`,
            requestBody: requestBody(input),
            responses: {
                201: response(`${singular} creado correctamente.`, ref(mutation)),
                400: errorRef('BadRequest'),
                409: errorRef('Conflict'),
                500: errorRef('InternalError'),
                503: errorRef('DatabaseUnavailable')
            }
        }
    };

    const resourcePath = {
        parameters: [{ $ref: '#/components/parameters/Id' }],
        get: {
            tags: [tag],
            summary: `Obtener ${singular} por ID`,
            operationId: `get${operationPrefix}ById`,
            responses: {
                200: response(`${singular} encontrado.`, ref(model)),
                ...commonErrors()
            }
        },
        put: {
            tags: [tag],
            summary: `Actualizar ${singular}`,
            description: 'Reemplaza los datos editables del recurso.',
            operationId: `update${operationPrefix}`,
            requestBody: requestBody(updateInput),
            responses: {
                200: response(`${singular} actualizado correctamente.`, ref(mutation)),
                ...commonErrors(true)
            }
        },
        delete: {
            tags: [tag],
            summary: `Eliminar ${singular}`,
            operationId: `delete${operationPrefix}`,
            responses: {
                200: response(`${singular} eliminado correctamente.`, ref('MessageResponse')),
                ...commonErrors(true)
            }
        }
    };

    return {
        [path]: collectionPath,
        [`${path}/{id}`]: resourcePath
    };
}

const paths = {
    ...addCrud({
        path: '/api/platos',
        tag: 'Platos',
        singular: 'un plato',
        plural: 'platos',
        model: 'Plato',
        input: 'PlatoInput',
        mutation: 'PlatoMutation',
        notes: 'La descripción y el restaurante asociado son opcionales; el precio debe estar entre 0 y 999.99.'
    }),
    ...addCrud({
        path: '/api/usuarios',
        tag: 'Usuarios',
        singular: 'un usuario',
        plural: 'usuarios',
        model: 'Usuario',
        input: 'UsuarioCreate',
        updateInput: 'UsuarioUpdate',
        mutation: 'UsuarioMutation',
        notes: 'Las respuestas no incluyen la contraseña; se almacena como hash.'
    }),
    ...addCrud({
        path: '/api/pedidos',
        tag: 'Pedidos',
        singular: 'un pedido',
        plural: 'pedidos',
        model: 'Pedido',
        input: 'PedidoInput',
        mutation: 'PedidoMutation',
        notes: 'El total se calcula con el precio del plato si no se envía. Las consultas incluyen datos del usuario y del plato.'
    }),
    ...addCrud({
        path: '/api/reservas',
        tag: 'Reservas',
        singular: 'una reserva',
        plural: 'reservas',
        model: 'Reserva',
        input: 'ReservaInput',
        mutation: 'ReservaMutation'
    }),
    ...addCrud({
        path: '/api/detalles_pedidos',
        tag: 'Detalles de pedido',
        singular: 'un detalle de pedido',
        plural: 'detalles de pedido',
        model: 'PedidoDetalle',
        input: 'PedidoDetalleInput',
        mutation: 'PedidoDetalleMutation'
    }),
    ...addCrud({
        path: '/api/restaurantes',
        tag: 'Restaurantes',
        singular: 'un restaurante',
        plural: 'restaurantes',
        model: 'Restaurante',
        input: 'RestauranteInput',
        mutation: 'RestauranteMutation',
        notes: 'El precio máximo debe ser igual o superior al precio mínimo y el usuario asociado debe existir.'
    }),
    '/api/health': {
        get: {
            tags: ['Sistema'],
            summary: 'Comprobar el estado del servidor y la base de datos',
            operationId: 'getHealth',
            responses: {
                200: response('Servidor y base de datos disponibles.', ref('Health')),
                503: response('La base de datos no está disponible.', ref('Health'))
            }
        }
    }
};

module.exports = {
    openapi: '3.0.3',
    info: {
        title: 'API ReFood',
        version: '1.0.0',
        description: 'Documentación interactiva de las APIs de ReFood. Los endpoints de creación y actualización reciben JSON.'
    },
    servers: [{ url: '/', description: 'Servidor actual' }],
    tags: [
        { name: 'Platos', description: 'Gestión de platos.' },
        { name: 'Usuarios', description: 'Gestión de usuarios. Las contraseñas nunca se devuelven.' },
        { name: 'Pedidos', description: 'Gestión de pedidos asociados a usuarios y platos.' },
        { name: 'Reservas', description: 'Gestión de reservas de restaurantes.' },
        { name: 'Detalles de pedido', description: 'Gestión de cantidades y pedidos asociados.' },
        { name: 'Restaurantes', description: 'Gestión de restaurantes.' },
        { name: 'Sistema', description: 'Estado del servidor.' }
    ],
    paths,
    components
};
