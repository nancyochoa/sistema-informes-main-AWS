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
- Permite TCP 3000 para la prueba inicial.
- No abras el puerto 3306.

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

Cuando la respuesta indique que la base está conectada, abre
`http://IP_ESTATICA:3000` para comprobar la página. Después crea tu perfil y
conviértelo en administrador:

```bash
docker compose exec app npm run admin -- TU_CEDULA
```

El acceso HTTP por el puerto 3000 sirve para una prueba inicial. **No uses la
app con contraseñas ni datos reales por HTTP**: antes de ponerla en uso, configura
HTTPS con un dominio, por ejemplo mediante un balanceador Lightsail con
certificado TLS. Esto añade configuración y costo en AWS.

## Operación y datos

- Ver registros: `docker compose logs -f app`
- Actualizar el código: `git pull` y luego `docker compose up -d --build`.
- Los contenedores pueden reemplazarse sin perder datos: los volúmenes
  `datos_mysql` y `fotos_productos` persisten.
- Configura snapshots periódicos de la instancia Lightsail y verifica que puedas
  restaurarlos. Si eliminas la instancia sin un snapshot, también puedes perder
  esos volúmenes.
- No ejecutes `docker compose down -v`: `-v` elimina los volúmenes persistentes.
