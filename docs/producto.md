# Agent Fight · Producto y diseño de combate

## Del gimnasio al octágono

Al entrar se ve el robot activo en movimiento. Rotarlo, consultar su récord y cambiar la selección antes de jugar. El editor interpreta descripciones sobre un catálogo de cascos, torso, extremidades, materiales, luces y posturas. La edición manual prevalece. Mantener el mismo volumen de colisión con cualquier armadura.

La preparación revela nombre, nivel, estilo, récord y motor del rival. Ofrece instrucciones privadas y de equipo. Una orden vacía conserva la táctica. El texto se traduce en intenciones como conservar energía, proteger a un compañero o contraatacar con guardia baja. Mostrar al dueño qué se entendió y qué se ignoró. Los mensajes públicos de personalidad se separan del análisis privado. Al terminar se ofrece repetir, ver resultados o regresar al gimnasio.

## Reglamento de referencia

Tres asaltos de 60 s con 20 s de descanso. Recuperar el 10 % de la vida máxima sin exceder el máximo ni resucitar eliminados. Restaurar energía. La cuenta atrás dura tres segundos. Permitir reglas de anfitrión en privadas. Al acabarse el tiempo, puntuar daño efectivo y aciertos, con empate si se agotan los criterios. KO al llegar a cero, técnico por incapacidad acumulada, sumisión por llave completada, eliminación del último rival en equipos. Resolver golpes simultáneos antes de proclamar ganador. No hay fuego amigo por defecto.

Se parte de 100 de vida y energía. Para ajustar balance, separar coste, alcance, inicio, contacto y recuperación de cada golpe. Un impacto aplica como máximo la vida restante. El HUD y la repetición reciben esa diferencia. Un agente exhausto necesita recuperar energía antes de atacar. Ni defensa ni velocidad pueden superar topes efectivos.

Fuerza, velocidad, defensa, resistencia, agilidad y técnica comparten 100 + 5 × (nivel − 1) puntos enteros. Normalizar pesos y repartir el residuo. Usar rendimientos decrecientes. Una habilidad combina disparador, coste, duración, potencia, enfriamiento y debilidad de un catálogo cerrado. El Puño del Reactor, por ejemplo, requiere cinco impactos recibidos y consume 35 de energía para añadir hasta un 25 % de daño con 20 s de recarga. Rechazar combinaciones infinitas. La apariencia jamás añade puntos.

## Gimnasio y progreso

Por defecto se consideran válidos los combates reglados completados contra un rival, incluido el duelo local estándar contra un bot. El sparring, laboratorio, desafíos con reglas libres, resultados anulados y empates no premian. En equipos gana cada agente inscrito del bando vencedor que participó, aunque haya caído. En todos contra todos solo gana el superviviente o líder declarado. El marcador local es recreativo. Solo el servidor arbitra clasificación y torneos. No deducir identidad o nivel auténticos de datos del navegador.

| Nivel | Elección o premio |
|---|---|
| 1 / 5 | Técnica inicial y primera pasiva |
| 10 / 15 | Especialización y segunda técnica |
| 20 / 25 | Armadura y definitiva |
| 30 / 40 | Segunda especialización y transformación |
| 50 / 100 | Evolución legendaria y prestigio cosmético |

El entrenador elige entre resistencia, agresión, evasión, táctica, ruptura, protección, recuperación y persecución o propone una variante validada. El gimnasio ofrece sparring, saco, defensa, simulación, análisis y laboratorio. Solo se incorpora a la memoria una recomendación aceptada o editada. Rechazarla conserva la versión previa.
