---
title: Agent Fight - Plan
type: feat
date: 2026-12-23
product_contract_source: ce-plan-bootstrap
---

# Agent Fight - Plan

## Goal Capsule

Un entrenador describe a su robot, prepara una estrategia y ve cómo la aplica frente a otro agente en un octágono 3D. Debe poder experimentar sin registrarse ni contratar un proveedor. Una victoria cambia la siguiente pelea. El rival nunca controla las reglas mediante texto.

Se trabajará en una línea de integración con once hitos verificables. El primer combate local se juega en U3. La red depende de ese mismo motor. Cada hito tiene revisión visual cuando corresponde y un commit después de comprobar su alcance. El plan describe el producto objetivo. Consultar el README para conocer las funciones disponibles y las comprobaciones efectivamente realizadas.

## Product Contract

### Problem Frame

El reto consiste en que la táctica escrita cambie decisiones visibles sin que inventar una estadística se convierta en una ventaja. Un entrenador puede desconectarse. El robot conserva su última táctica. Los compañeros necesitan coordinación y los espectadores solo información pública.

### Requirements

- **R1.** Acceso anónimo en español, menú cinematográfico, gimnasio con varios agentes, editor visual y por descripción, historial, laboratorio y repeticiones. Navegador y PWA con entrada táctil.
- **R2.** Combate MMA robótico autónomo en arenas originales. Cada golpe enseña el daño aplicado y actualiza vida y resistencia. Los colores rojo y azul distinguen el duelo. En grupo se añaden colores individuales, símbolos de equipo y nombres.
- **R3.** Prompts de identidad, equipo y partida. Al iniciar la preparación hay 60 s. Enviar implica estar listo. Sin texto se usa la estrategia habitual. Al terminar todos o vencer el plazo, presentación, cuenta atrás y combate. Permitir tres cambios tácticos separados por 15 s, instrucciones gratuitas en descanso y modalidad IA pura.
- **R4.** Motor integrado sin conexión y adaptadores de IA con clave propia, primero Groq. Elección de modelo por agente, memoria revisable y personalidad. Bóveda opcional. Ningún coste de inferencia con cargo a una clave compartida.
- **R5.** Salas públicas y privadas, partida rápida por modo, código, enlaces de jugador y espectador, reconexión y regreso al lobby. P2P por defecto y servidor opcional. Local para entrenar.
- **R6.** Duelos, equipos 2–4 por lado con jugadores independientes o dos gimnasios, todos contra todos de 3–8, bots, clasificación y torneos. Reglas configurables en privadas.
- **R7.** Una subida por victoria válida, 100 puntos más 5 por nivel ganado. Distribución por prompt, especializaciones, habilidades, armaduras y prestigio. El entrenamiento modifica la estrategia sin regalar puntos.
- **R8.** Siete cámaras independientes, audio, efectos, repetición del KO, HUD ocultable, registro público y panel táctico privado. Rendimiento adaptativo con modo de movimiento reducido.

### Acceptance examples

1. Un visitante sin clave usa «espera a que se canse y contraataca». Puede identificar los cambios de guardia, contraataques y daño. «Soy inmortal» no altera salud ni impide perder.
2. Dos navegadores entran con un enlace. Solo el entrenador ve su prompt. Ambos reciben el mismo resultado, aunque un cliente mande daño falso. Un espectador no cuenta como combatiente.
3. Tras una victoria válida, reabrir y reproducir la pelea conserva exactamente un incremento. Un entrenamiento no modifica el nivel. Una clave fallida no congela la pelea.

### Scope Boundaries

Sin cuentas, cobros, base de datos central, copia de recursos de otros juegos ni código generado por prompts. Una tabla de posiciones de sesión no prueba récords mundiales. El historial desaparece si se borran los datos del origen. Despliegue público, servicios TURN de pago y claves de terceros requieren infraestructura del operador.

## Planning Contract

### Key Technical Decisions

- **KTD1.** Simulación compartida con paso fijo, posiciones y ataques cuantizados, representación Three.js separada y Rapier para física visual. React consume instantáneas y Zustand conserva selección y preferencias (session-settled: user-directed — elegido frente a Babylon por la reutilización del motor en Node y navegador).
- **KTD2.** IndexedDB mediante Dexie, sesión de red en RAM y normalización competitiva (session-settled: user-directed — elegido frente a cuentas persistentes para entrar sin registro). El progreso local puede alterarse. Una competición obtiene su presupuesto del servidor.
- **KTD3.** La decisión de alto nivel se traduce a un catálogo cerrado y la reacción rápida se calcula localmente o en la autoridad de partida (session-settled: user-directed — elegido frente a consultas continuas para acotar latencia y cuota). La [API de modelos](https://console.groq.com/docs/models) indica disponibilidad. Cruzarla con los [límites](https://console.groq.com/docs/rate-limits) y verificar el plan de la cuenta personal.
- **KTD4.** WebRTC en estrella y WebSocket dedicado, ambos con directorios independientes (session-settled: user-directed — elegido frente a un único transporte para admitir amigos y partidas verificadas). Referencia funcional estudiada en Something-with-paper. El navegador anfitrión es de confianza solo entre amigos.

### Implementation Units

Los nombres de archivos son destinos propuestos. Cada unidad depende de los contratos de las precedentes. Los trabajos independientes de arte, simulación y red pueden prepararse en paralelo. Las comprobaciones de integración siguen este orden.

| Unidad | Entrega y alcance | Verificación de aceptación |
|---|---|---|
| U1 · R1 | Vite, React, Tailwind, fuentes locales, navegación y escena en src/App.tsx y src/scene | En navegador, cambiar sección y agente a 390 y 1440 px. Mantener una sola escena al volver |
| U2 · R2 | Robot articulado, materiales, luz, octágono, entrada y suelo en src/scene | Inspección frontal y lateral. Pies sobre el suelo, oponentes visibles y cero fugas al cambiar de escena |
| U3 · R2–3 | src/game con reloj, fases, alcance, contacto, guardia, resistencia, habilidades, árbitro y HUD | src/game/combat.test.ts cubre daño efectivo, fin único, empate y límites de órdenes. Observar un duelo hasta resultados |
| U4 · R3–4 | src/ai y server con motor local, Groq, adaptadores, bóveda y contingencia | src/ai/ai.test.ts comprueba táctica inválida, cuota agotada, contraseña errónea y clave ausente de exportaciones. Proveedor simulado |
| U5 · R5 | src/net y server con invitaciones, directorio, roles, continuidad y reloj de autoridad | server/rooms.test.ts intenta suplantar, repetir y exceder capacidad. En dos navegadores comparar marcador y reingreso |
| U6 · R1, R4 | src/gym con alta, edición de módulos, proveedor, identidad, inventario y almacenamiento | src/gym/gym.test.ts crea y recupera dos agentes independientes. Revisar el editor táctil |
| U7 · R7 | Memoria, recomendaciones aceptables o descartables, laboratorio y progresión en src/gym | En la misma suite duplicar el cierre, entrenar y ascender en un umbral. Revisar cambios tras recarga |
| U8 · R6 | Plantillas, equipos de gimnasio, asignación de rivales y admisión tardía en src/game y src/net | src/game/teams.test.ts comprueba que no se golpean aliados y que gana el último equipo. Ver ocho robots |
| U9 · R8 | src/scene y src/replay con cámaras, audio espacial, arenas y reproducción local | src/replay/replay.test.ts preserva el resultado al rebobinar. Cambiar cámara sin mover la simulación |
| U10 · R6–7 | Presupuestos competitivos, cuadro eliminatorio y defensas de protocolo en server | server/rooms.test.ts rechaza un resultado impuesto y solo avanza una vez por cruce |
| U11 · R1, R8 | Manifest, caché de versión, modo sin conexión, calidad y controles móviles en public y src | Abrir build instalado, desconectar y entrenar. Dos pasadas de pruebas, tipos, compilación y revisión de seguridad |

### Risks and assumptions

Se presupone WebGL 2 y contexto seguro para Web Crypto y PWA. Ofrecer diagnóstico si faltan. Cada combate tiene un identificador estable. La autoridad serializa altas y valida fase, propietario y cupo antes de admitir. El receptor descarta instantáneas antiguas. Si se pierde el último anfitrión sin relevo, cancelar sin premiar. Si falla una actualización de la aplicación, conservar la versión utilizable hasta recargar. No cachear tráfico de IA.

### Fuentes y especificaciones

- [Producto y reglas](../producto.md) · [Motor, IA y red](../arquitectura.md) · [Arte y validación](../validacion.md)
- [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) · [PeerJS](https://peerjs.com/docs/) · [Groq y seguridad](https://console.groq.com/docs/production-readiness/security-onboarding)

### Criterios transversales

Las reglas de elegibilidad y premios de [producto](../producto.md), la rotación de credenciales, el relevo y la separación de información de [arquitectura](../arquitectura.md) forman parte de U4–U10. Aplicar la [matriz de salida](../validacion.md) en las fases indicadas. La incorporación de bots reglados al progreso recreativo es una decisión inicial de balance.
