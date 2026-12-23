# Dirección de arte y pruebas de aceptación

## Composición

Liga profesional de robots. Metal oscuro, iluminación de borde, dorsales legibles, esquinas rojas y azules y focos de estadio. En el menú, la silueta y el visor del robot seleccionado deben quedar despejados a ambos lados del cambio de orientación. Mostrar respiración mecánica y postura de guardia. Cambiar de agente actualiza cuerpo y ficha juntos. Movimiento reducido suprime vibraciones, acercamientos y recorridos de cámara. El gimnasio agrupa los agentes disponibles.

Genesis Arena usa gradas y luces, Neon District una azotea, The Foundry metal caliente, Zero Gravity una estación orbital, Underground un club, Digital Core geometría holográfica y Colosseum X arcos monumentales. Mantener el combate legible por encima de cada ambientación. Director, lateral, aérea, seguimiento, primera persona, libre y espectador son vistas locales. La cámara lenta solo afecta a las repeticiones.

## Matriz de salida

- Revisar manualmente a 390, 768 y 1440 px. Comprobar navegación con teclado, rotación táctil, composición del robot, orientación, HUD ocultable y contraste de indicadores. Verificar que iniciar y salir no acumule canvas ni audio.
- Probar bot local sin credencial, prompt vacío, intervención consumida, bloqueo temporal, pausa entre asaltos y repetición. Un impacto de 15 sobre 4 HP muestra 4. Las pruebas de regresión se hacen en la capa más baja que detecta el defecto.
- En ambos transportes abrir una pública, usar partida rápida con y sin cupo, ocultar una privada del directorio y probar invitaciones de ambos roles. Intentar unirse dos veces, exceder plazas, reusar credencial, mandar un golpe o alterar el reloj. Entrar tarde en FFA y observar qué ocurre al desconectar al anfitrión.
- Simular respuestas de IA sin usar claves reales. Comprobar denegación, caducidad, límite de cuota y texto incompatible. Examinar mensajes públicos, almacenamiento y cachés para descartar datos privados.
- Con un resultado duplicado entre pestañas debe existir una sola victoria. Verificar empate, entrenamiento, torneo y equipos. Probar instalación y recarga sin red con un build de producción. Registrar por separado automatización y pruebas manuales pendientes.

## Verificación de la rama de desarrollo

Se probó la aplicación integrada con Node 26 y Chrome local. Las once unidades se organizaron por commits, con componentes desarrollados en paralelo. Las comprobaciones de integración corresponden al conjunto de la rama. Los commits intermedios pueden depender de archivos que se incorporaron después.

- Dos ejecuciones de las 50 pruebas de Vitest, comprobación de tipos, compilación y auditoría de dependencias. La batería incluye simulación, tácticas, límites de habilidades, autorización, reservas, torneo, ejercicios de entrenamiento, repetición, acreditación entre pestañas y respuestas simuladas de IA.
- En Chrome se jugaron duelos locales y partidas en dos contextos independientes por WebSocket y WebRTC. Se compararon los finales, se envió una instrucción en 2v2 de gimnasios, se cerró la pestaña anfitriona con relevo P2P autorizado y se comprobó que el nuevo anfitrión podía dar una orden. Se usó señalización de prueba en la máquina local.
- Se recorrieron el editor de agentes, el gimnasio, el laboratorio, la configuración de IA, las órdenes, el análisis, la repetición y el historial. Se comprobó el guardado de la segunda especialización con un perfil de prueba de nivel 30.
- Se revisaron vistas de 390, 768 y 1440 px. Se recargó sin conexión tras instalar la caché de producción y se inició entrenamiento 4v4. Las pruebas de navegador usaron ventanas de escritorio con dimensiones móviles.
- Quedan por verificar equipos móviles físicos, navegadores distintos de Chrome, redes externas con restricciones NAT, señalización pública, modelos reales y capacidad de servicio bajo carga. No se usaron claves reales ni infraestructura de pago.
