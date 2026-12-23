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
