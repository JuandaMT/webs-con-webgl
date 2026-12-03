// ─────────────────────────────────────────────────────────────
//  Aquí pones TÚ lo personal. Todo lo demás es la maquinaria.
//  Tipos de día: mensaje · foto · vale · cancion · pista · quiz
//  Fotos: guárdalas en la carpeta fotos/ (01.jpg, 02.jpg…).
// ─────────────────────────────────────────────────────────────
export const NOMBRE = "mi amor";
export const FIRMA = "Tu chico";
export const BIENVENIDA =
  "24 puertitas, una por día. Cada mañana se abre una nueva. Sin prisa, sin trampas: cada una en su día.";

export const DIAS = [
  { tipo: "mensaje", titulo: "Empezamos", texto: "Este año quería regalarte algo que se abriera poco a poco, como a mí me gusta quererte: un detalle cada día. Hoy, solo gracias por existir." },
  { tipo: "foto", titulo: "Aquel día", texto: "Una foto que me hace sonreír siempre.", foto: "fotos/02.jpg" },
  { tipo: "vale", titulo: "Vale por un masaje", texto: "De los largos, sin mirar el reloj.", vale: "Canjeable cuando quieras, sin avisar." },
  { tipo: "cancion", titulo: "Nuestra canción de hoy", texto: "Ponla con los cascos y piensa en mí un ratito.", enlace: "https://www.youtube.com/" },
  { tipo: "quiz", titulo: "¿Cuánto me conoces?", pregunta: "¿Dónde fue nuestra primera cita?", opciones: ["En el cine", "En un bar", "Paseando", "En casa"], correcta: 2, acierto: "¡Claro que sí! Cómo olvidarlo.", fallo: "Casi… ¡pero lo sabes de sobra!" },
  { tipo: "mensaje", titulo: "Lo que más me gusta", texto: "Tu risa cuando intentas aguantártela. Pasa mucho y nunca se me hace repetida." },
  { tipo: "pista", titulo: "Primera pista", texto: "Hay un regalo final y esto es solo el principio del acertijo.", pista: "Es algo que se abre… y que no cabe en un calcetín." },
  { tipo: "vale", titulo: "Vale por una noche de peli", texto: "Tú eliges la peli, yo las palomitas y la manta.", vale: "Sin quejas por mi parte (casi)." },
  { tipo: "foto", titulo: "Nosotros", texto: "Otro de esos momentos de «qué bien estamos».", foto: "fotos/09.jpg" },
  { tipo: "mensaje", titulo: "Una promesa pequeña", texto: "Prometo seguir escuchándote cuando cuentas lo mismo por tercera vez. Con ganas." },
  { tipo: "quiz", titulo: "Otra, que me encanta", pregunta: "¿Qué es lo primero que pido cuando llego a tu casa?", opciones: ["Un abrazo", "La cena", "El wifi", "El mando"], correcta: 0, acierto: "Y el segundo también.", fallo: "Mentira, es un abrazo. Siempre." },
  { tipo: "cancion", titulo: "Para el viernes", texto: "Una que suena mejor bailando en la cocina.", enlace: "https://www.youtube.com/" },
  { tipo: "vale", titulo: "Vale por un desayuno", texto: "En la cama, con todo lo que se te antoje.", vale: "Válido cualquier fin de semana." },
  { tipo: "mensaje", titulo: "Mitad del camino", texto: "Ya llevamos la mitad. Qué rápido pasa lo bueno… por eso lo vamos a alargar todo lo posible." },
  { tipo: "pista", titulo: "Segunda pista", texto: "El acertijo avanza.", pista: "Tiene que ver con algún sitio al que nunca hemos ido juntos." },
  { tipo: "foto", titulo: "Un recuerdo", texto: "Mira qué guapa saliste. Como siempre.", foto: "fotos/16.jpg" },
  { tipo: "vale", titulo: "Vale por elegir el plan", texto: "Hoy mando tú. Sin discutir.", vale: "Incluye elegir el sitio y la hora." },
  { tipo: "mensaje", titulo: "Gracias", texto: "Por las veces que me aguantaste de mal humor y por las que ni lo notaste." },
  { tipo: "quiz", titulo: "Última de preguntas", pregunta: "¿Cuántos días faltan para Navidad?", opciones: ["Cinco", "Seis", "Siete", "Ocho"], correcta: 1, acierto: "¡Bien! Hoy es 19.", fallo: "Hoy es 19… cuenta, cuenta." },
  { tipo: "cancion", titulo: "Villancico a mi manera", texto: "Cántala fatal conmigo, que es lo que mola.", enlace: "https://www.youtube.com/" },
  { tipo: "pista", titulo: "Tercera pista", texto: "Casi está.", pista: "Se estrena en Nochebuena. Vas a necesitar abrigo." },
  { tipo: "vale", titulo: "Vale por un día sin móvil", texto: "Tú y yo. Y nadie más (salvo el perro, si hay).", vale: "A canjear con 24 h de antelación." },
  { tipo: "mensaje", titulo: "Mañana, Nochebuena", texto: "Ya casi. Mañana viene lo gordo, pero hoy quería decirte lo evidente: te quiero." },
  { tipo: "final", titulo: "Feliz Navidad", texto: "El regalo final es…", final: "Escribe aquí la sorpresa del 24. Puede ser un viaje, una cena, una carta…" },
];
