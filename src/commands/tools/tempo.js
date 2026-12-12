'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'tempo',
  aliases: ['meteo', 'weather'],
  description: 'Météo d\'une ville',
  category: 'tools',
  async execute({ sock, jid, args, prefix }) {
    const city = args.join(' ').trim();
    if (!city) return sendText(sock, jid, `Usage : ${prefix}tempo <ville>\nEx. ${prefix}tempo Douala`);

    try {
      const { data } = await axios.get('https://wttr.in/' + encodeURIComponent(city), {
        params: { format: 'j1', lang: 'fr' },
        timeout: 15000,
        headers: { 'User-Agent': 'curl/8.0' },
      });
      const c = data?.current_condition?.[0];
      const area = data?.nearest_area?.[0];
      if (!c) return sendText(sock, jid, `Ville introuvable : ${city}`);

      const name = area?.areaName?.[0]?.value || city;
      const region = area?.region?.[0]?.value;
      const country = area?.country?.[0]?.value;
      const where = [name, region, country].filter(Boolean).join(', ');
      const desc = c.lang_fr?.[0]?.value || c.weatherDesc?.[0]?.value || '—';
      const today = data.weather?.[0];
      const text =
        `🌤️ *Météo — ${where}*\n` +
        `${desc}\n` +
        `🌡 ${c.temp_C}°C (ressenti ${c.FeelsLikeC}°C)\n` +
        `💧 Humidité : ${c.humidity} %\n` +
        `💨 Vent : ${c.windspeedKmph} km/h\n` +
        (today ? `📉 Aujourd'hui : ${today.mintempC}° / ${today.maxtempC}°` : '');
      await sendText(sock, jid, text.trim());
    } catch (_) {
      await sendText(sock, jid, 'Météo indisponible pour le moment.');
    }
  },
};