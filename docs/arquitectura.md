# Autoridad, datos y seguridad

## Ciclo de sesión

Sala → preparación → entrada → combate ↔ descanso → resultado → sala. Cada mensaje tiene una versión, una partida y una secuencia. La autoridad aplica el paso fijo y publica estados numerados. La vista interpola y anima. Las entradas expresan tácticas permitidas. Validar finitud, tamaño, rangos, fase, propiedad, presupuesto, frecuencia y objetivo. Jamás aceptar daño, reloj, nivel oficial o ganador declarados por el cliente. La simulación debe terminar sin render ni proveedor.

- Local para bots y entrenamiento. Guardar historial y premio bajo un ID único de partida en una transacción IndexedDB. Una segunda pestaña no duplica el premio.
- P2P casual público o privado en estrella con señalización PeerJS. El anfitrión simula y puede falsear el resultado. Marcar la partida como no verificada. Usar relevo por sucesor acordado, generación y último estado confirmado. Ante dos autoridades incompatibles se anula el premio. Una red restrictiva puede necesitar TURN.
- WebSocket con proceso Node y directorio en RAM. Dueño de sala configura e inicia. Solo el proceso arbitra competiciones y torneos. Al desconectarse el entrenador el agente continúa. Reservar el puesto 30 s con credencial de sesión aleatoria ajena al enlace y rotada al reconectar. Invalidar sockets antiguos. Reiniciar el proceso descarta las salas.

Partida rápida busca una sala pública compatible con cupo o crea una si no existe. Un fallo de conexión se muestra. Invitar por código o enlace con transporte y rol. Separar hasta cuatro espectadores con 4 s de retraso. En 1v1, 2v2 y competición, un jugador tardío espera otra pelea. En equipos casuales grandes se suma en la siguiente ronda si hay cupo. Todos contra todos permite incorporación instantánea configurable. Conservar las inscripciones de torneo.

## IA privada

El entrenador conserva identidad y memorias. Evaluar una vez al preparar, tras eventos de ronda y cuando envía órdenes. Limitar llamadas por combate, combinar órdenes y enfriar ante 429. Invalidar respuestas de sesiones antiguas. El motor integrado reconoce estilos y condiciones concretos y ante texto desconocido mantiene la estrategia base. La IA externa devuelve datos acotados. Ningún texto se ejecuta. Mostrar resúmenes de decisiones observables.

La clave personal se descifra en el navegador solo al desbloquear. Mantenerla en memoria o cifrar con Web Crypto, PBKDF2 con sal aleatoria y AES-GCM con IV nuevo. Usar solo un intermediario HTTPS de confianza hacia proveedor autorizado. El operador puede ver la solicitud en tránsito por su proceso. Nunca incluir credenciales en URL, señalización, sala, registros, caché ni repeticiones. Solo el proveedor seleccionado y el intermediario reciben el contexto necesario. Permitir borrar claves. La bóveda desbloqueada no resiste extensiones hostiles ni XSS. Los atajos de inspección son disuasorios. La validación permanece en la autoridad.

Prever adaptadores para Gemini, OpenRouter y, mediante conector local, Ollama y LM Studio. Empezar con Groq. Una cuenta de pago puede generar cargos personales. No hay claves de empresa. La disponibilidad gratuita cambia y el listado de modelos no acredita un saldo.
