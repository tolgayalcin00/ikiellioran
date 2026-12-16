<?php
/* ikiellioran ayarları. Bu dosyanın adını config.php yap ve bilgileri doldur. */

// MySQL bağlantısı (hosting panelinde oluşturduğun veritabanı)
define('DB_HOST', 'localhost');
define('DB_NAME', 'veritabani_adi');
define('DB_USER', 'kullanici_adi');
define('DB_PASS', 'sifre');

// Kurulum ve cron adresini korumak için uzun, rastgele bir anahtar yaz (harf ve rakam).
define('CRON_KEY', 'buraya-uzun-rastgele-bir-anahtar-yaz');

// Güncelleme sıklığı (dakika)
define('EVERY_FULL', 60);   // fikstür, sonuçlar, puan tabloları, gol tahminleri
define('EVERY_ODDS', 30);   // iddaa oranları
define('EVERY_LIVE', 2);    // maç saatlerinde canlı skorlar

// API-Football anahtarı (sakat ve cezalı oyuncular için; api-football.com'da ücretsiz hesap açıp panelden kopyala).
// Boş bırakırsan eksikler çekilmez, site yine çalışır.
define('APIF_KEY', '');
