# Agent Fight

Crea un robot, escribe cómo quieres que pelee y observa el combate en un octágono 3D. Puedes jugar contra bots sin cuenta ni clave de IA. El gimnasio, el historial y las repeticiones se guardan en el navegador.

## Primer combate

Usa Node.js 22.12 o posterior y un navegador moderno con WebGL 2 e IndexedDB. El desarrollo se verificó con Node 26 y Chrome.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Abre [el juego local](http://127.0.0.1:5173). En **Jugar**, prueba «Mantén la distancia. Cuando el rival se canse, contraataca con patadas». Pulsa **Enviar y pelear**. Si dejas las instrucciones en blanco, se conserva la estrategia habitual. Abre **Táctica** para ver qué está haciendo tu robot, o **Registro** para consultar los golpes.

Para usar las salas de servidor o los proveedores de IA en la nube, ejecuta también en otra terminal del mismo proyecto.

```sh
npm run server
```

El proceso Node escucha en `127.0.0.1:8787`. Vite reenvía `/match` y `/api` al proceso. Las salas están en memoria y desaparecen si reinicias el servidor. La persistencia personal usa IndexedDB, sin una base de datos central. Usa el mismo origen para volver a tu gimnasio. Cambiar de dominio, puerto o perfil de navegador crea un espacio de datos distinto.

## Reglas

- **Combate**. Hay tres asaltos de 60 segundos con descansos de 20. El descanso restaura la energía y hasta 10 de vida de los supervivientes. Se puede ganar por KO, KO técnico, sumisión, eliminación o puntos.
- **Entrenador**. Cada participante dispone de 60 segundos de preparación. Cuando todos envían su estrategia, comienza la cuenta atrás. Se permiten tres órdenes durante la pelea, separadas por 15 segundos. En el descanso son gratuitas. IA pura bloquea las intervenciones humanas.
- **Progreso**. Cada victoria válida suma un nivel y cinco puntos al presupuesto inicial de 100. El motor reparte los puntos entre seis atributos. Cuentan las partidas locales regladas contra bots y las salas públicas. Los entrenamientos, el laboratorio, las salas privadas y los empates quedan fuera. En equipo reciben el resultado los agentes participantes de cada entrenador.
- **Gimnasio**. Edita la identidad, el modelo, el aspecto y los recuerdos de cada robot. Las recomendaciones se incorporan cuando las aceptas. El historial muestra 25 resultados y conserva las 12 repeticiones más recientes.
- **Vista**. Siete entornos y siete cámaras. Arrastra para girar el robot del menú o la cámara libre. Pulsa la ficha de un luchador para seguirlo. En Ajustes puedes reducir movimiento, sonido y calidad gráfica.

## Multijugador

En **Multijugador**, elige el transporte y la modalidad. Usa **Partida rápida** en dos navegadores o crea una sala y comparte su código o enlace. Los jugadores deben llegar al mismo servicio. Un enlace de localhost solo es útil en esa máquina. El anfitrión inicia la preparación. Hay invitaciones para espectadores, con cuatro plazas y cuatro segundos de retraso.

- **P2P** usa WebRTC y señalización PeerJS. El anfitrión simula la pelea y puede alterar el resultado. Úsalo con personas de confianza. El relevo es opcional y requiere que todos los entrenadores lo autoricen. El sucesor recibe una copia con las tácticas interpretadas y las credenciales de recuperación. Las claves de IA y los prompts originales quedan fuera de esa copia. Sin relevo, perder al anfitrión puede interrumpir la partida.
- **Servidor** usa WebSocket y una simulación autoritativa. Los clientes envían intenciones. El servidor valida los puestos, las órdenes, el reloj y los resultados. Reserva una plaza 30 segundos al perder la conexión. Clasificatorias y torneos de 4 u 8 participantes se arbitran en este modo con nivel normalizado. La clasificación pertenece a la sesión.
- **Equipos**. En 2v2, 3v3 y 4v4 cada persona dirige un agente. En duelo de gimnasios cada dueño inscribe de dos a cuatro agentes. Todos contra todos admite de tres a ocho participantes. Las salas privadas permiten ajustar las reglas al crearlas. Una sala conserva su condición pública o privada durante toda su vida.

La señalización P2P usa el servicio predeterminado de PeerJS. Para alojar el tuyo, define `VITE_PEER_SERVER_URL` con la URL del PeerServer antes de iniciar Vite o compilar. Las redes con NAT restrictivo pueden requerir un relay TURN. Si falla la conexión directa, usa **Servidor**.

## IA y privacidad

El motor integrado interpreta instrucciones en español e inglés sobre estilos, objetivos, energía, condiciones y técnicas de un catálogo cerrado. Puedes escribir texto libre. El motor ignora peticiones de invulnerabilidad, daño arbitrario o control del rival. No ejecuta código del prompt.

1. En **Conectar IA**, selecciona Groq y abre [la consola de claves](https://console.groq.com/keys). Comprueba el plan y los [límites personales](https://console.groq.com/settings/limits).
2. Introduce tu clave en el juego y conecta. El listado cruza los modelos disponibles con una selección del plan gratuito. El proveedor puede cambiar precios, cuotas y disponibilidad. Una cuenta de pago puede generar cargos personales.
3. En **Mi gimnasio**, elige un modelo para el agente y guarda. También hay adaptadores para Gemini, OpenRouter, Ollama y LM Studio. Los dos últimos requieren un servidor local compatible y permiso para el origen de la página.

El juego no incluye una clave compartida. Las claves quedan en memoria salvo que elijas la bóveda local cifrada. El intermediario Node recibe la clave y el contexto de cada solicitud en la nube. Usa un servidor de confianza sobre HTTPS. Evita registrar cabeceras o cuerpos de solicitudes. Los modelos locales se consultan directamente en el equipo del jugador.

La IA externa interpreta las órdenes y la preparación con texto. En local, el agente principal también puede reevaluar su táctica una vez por asalto. En red la autoridad ejecuta las condiciones recibidas sin depender de llamadas al proveedor durante la simulación. Si falla una consulta se conserva la táctica previa o se usa el intérprete integrado.

Bloquear atajos de inspección y el menú contextual del lienzo solo disuade. El dueño del navegador puede modificar su cliente, sus datos locales y su simulación P2P. El modo competitivo aplica las reglas en el servidor. Sin cuentas no existe un récord global verificable.

## Compilación y pruebas

```sh
npm run check
npm test
npm run build
npm run preview -- --host 127.0.0.1
```

Abre [la compilación local](http://127.0.0.1:4173) y deja terminar la instalación de la caché antes de desconectarte. El service worker de producción guarda los archivos del juego. Las solicitudes de IA quedan excluidas. La primera descarga incluye Three.js y el módulo de física visual Rapier, por lo que Vite advierte del tamaño de los paquetes.

Para alojarlo, sirve `dist/` en la raíz de un sitio HTTPS. Reenvía `/api/` y `/match` al proceso Node preservando `Host`, `Origin` y la actualización de WebSocket. El proceso de partidas no sirve los archivos estáticos. Usa WSS y desactiva la caché del intermediario. Antes de abrir el servicio al público, configura límites de tráfico y revisa la infraestructura de señalización.

Consulta el [plan](docs/plans/2026-12-23-001-feat-agent-fight-plan.md), las [reglas de diseño](docs/producto.md), la [arquitectura](docs/arquitectura.md) y los [criterios de validación](docs/validacion.md).
