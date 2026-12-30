# Despliegue sencillo en AWS Lightsail

Esta configuración ejecuta la página, la API y MySQL en una instancia Lightsail
con Docker Compose. La base de datos y las fotos se guardan en volúmenes Docker;
no se publica el puerto de MySQL. No crea recursos en AWS ni reemplaza los
backups.

## 1. Crear la instancia

En AWS Lightsail, crea una instancia Linux/Unix con Ubuntu LTS. Para ejecutar
la app y MySQL en la misma máquina, elige un plan con al menos 2 GB de memoria.
Asigna una IP estática a la instancia.

En la configuración de red de Lightsail:

- Permite SSH (TCP 22), restringido a tu IP cuando sea posible.
- Permite TCP 80 y 443 para HTTPS con Caddy (ver paso 5).
- No abras el puerto 3000 ni el 3306: la app solo escucha en `127.0.0.1:3000`.

## 2. Instalar Docker

Conéctate por SSH y ejecuta:

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

Cierra la sesión SSH y vuelve a entrar para que se aplique el grupo `docker`.
Comprueba la instalación:

```bash
docker --version
docker compose version
```

## 3. Obtener el proyecto y configurar secretos

Clona el repositorio desde la instancia y entra a su carpeta:

```bash
git clone <URL_DEL_REPOSITORIO>
cd <CARPETA_DEL_REPOSITORIO>
cp .env.example .env
```

Genera tres valores distintos con `openssl rand -hex 32` y ponlos en `.env`:

- `JWT_SECRETO`: firma las sesiones.
- `BD_CLAVE`: contraseña del usuario de la aplicación para MySQL.
- `BD_ROOT_CLAVE`: contraseña de administración de MySQL.

No publiques ni compartas el archivo `.env`.

## 4. Iniciar y comprobar

Desde la carpeta del proyecto:

```bash
docker compose up -d --build
docker compose ps
curl http://localhost:3000/api/salud
```

Cuando la respuesta indique que la base está conectada, configura HTTPS con
Caddy (paso 5) y abre la dirección `https://...nip.io` que te quede. Después
crea tu perfil y conviértelo en administrador:

```bash
docker compose exec app npm run admin -- TU_CEDULA
```

**No uses la app con contraseñas ni datos reales por HTTP**: `docker-compose.yml`
solo publica el puerto 3000 en `127.0.0.1`, así que el navegador debe entrar por
HTTPS a través de Caddy.

## 5. HTTPS sin comprar un dominio (Caddy + nip.io)

`nip.io` (y su alternativa `sslip.io`) es un servicio DNS gratuito que resuelve
cualquier nombre que contenga una IP hacia esa IP. Con la **IP estática pública**
de la instancia, por ejemplo `54.12.34.56`, el nombre
`informes-54-12-34-56.nip.io` apunta a `54.12.34.56` sin registrar dominio ni
tocar DNS. Caddy obtiene y renueva automáticamente un certificado de Let's
Encrypt usando el puerto 80 (desafío HTTP-01), así que el navegador ve candado
válido. Coste adicional en AWS: **$0** (no hace falta balanceador).

1. Copia la **IP estática pública** de la instancia en la consola de Lightsail y
   construye el nombre cambiando los puntos por guiones:
   `informes-<IP-CON-GUIONES>.nip.io`. Comprueba que resuelve:

```bash
nslookup informes-54-12-34-56.nip.io
# debe devolver la IP estática de la instancia
```

2. Instala Caddy desde su repositorio oficial:

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install -y caddy
```

3. Reemplaza el puerto en `docker-compose.yml` por `127.0.0.1:3000:3000` y
   recrea solo `app` (la base y las fotos no se tocan):

```bash
cd <CARPETA_DEL_REPOSITORIO>
sed -i 's/- "3000:3000"/- "127.0.0.1:3000:3000"/' docker-compose.yml
docker compose up -d app
```

4. Escribe `/etc/caddy/Caddyfile` con tu nombre (plantilla en
   `deploy/Caddyfile`) y recarga:

```bash
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
informes-54-12-34-56.nip.io {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
EOF
sudo systemctl reload caddy
```

5. Verifica desde la instancia y desde tu PC:

```bash
curl -s http://localhost:3000/api/salud
curl -s https://informes-54-12-34-56.nip.io/api/salud
# Ambos deben devolver {"estado":"ok","baseDeDatos":"conectada"}
```

Caddy redirige HTTP a HTTPS automáticamente. Si Let's Encrypt reporta límite de
certificados para `nip.io`, cambia el dominio en el Caddyfile a
`informes-54-12-34-56.sslip.io` y recarga.

> Limitación: `nip.io`/`sslip.io` son DNS públicos de terceros pensados para
> pruebas y proyectos, no para producción crítica. Si más adelante compras un
> dominio, basta con cambiar el nombre en el Caddyfile y Caddy emitirá uno nuevo.

## Operación y datos

- Ver registros: `docker compose logs -f app`
- Actualizar el código: `git pull` y luego `docker compose up -d --build`.
- Los contenedores pueden reemplazarse sin perder datos: los volúmenes
  `datos_mysql` y `fotos_productos` persisten.
- Configura snapshots periódicos de la instancia Lightsail y verifica que puedas
  restaurarlos. Si eliminas la instancia sin un snapshot, también puedes perder
  esos volúmenes.
- No ejecutes `docker compose down -v`: `-v` elimina los volúmenes persistentes.
