# Propuesta e implementación en la nube (Free Tier / Plus Free Tier)

**Proyecto:** Sistema de informes (React + Vite · Node.js/Express · MySQL)
**Proveedor seleccionado:** Amazon Web Services (AWS) — **Amazon Lightsail**
**URL pública de despliegue:** `https://sistema-informes-aws-32-198-164-101.nip.io`
**Estado:** desplegado, accesible por HTTPS y verificado funcionalmente (70/70 pruebas en producción).

---

## 1. Justificación del proveedor seleccionado (Oracle Cloud, Google Cloud o AWS)

Se seleccionó **AWS** mediante un plan de **Amazon Lightsail** cubierto con los
**créditos del AWS Free Tier / cuenta de estudiante**. Los criterios de decisión
fueron el Coste, la simplicidad operativa y la suficiencia de recursos para
ejecutar la aplicación completa (frontend, API y MySQL) en un solo entorno:

| Criterio | AWS Lightsail (elegido) | Oracle Cloud Always Free | Google Cloud Always Free |
|---|---|---|---|
| Recurso computable | Instancia Ubuntu LTS de **2 GB RAM** | 2 VM ARM (hasta 4 GB RAM c/u) | `e2-micro` (1 GB RAM, 2 vCPU compartidas) |
| Coste en cuenta nueva / estudiante | ~**USD 12/mes** descontado de créditos Free Tier ($100–$200) | $0 (si hay disponibilidad de ARM) | $0 (dentro de cuotas mensuales) |
| Suficiencia para app + MySQL | **Sí** (2 GB para Node + MySQL 8.4) | Sí | **No**: 1 GB resulta ajustado para Node + MySQL + build |
| IP pública estática | Incluida sin coste al adjuntarla | Requiere configuración adicional | Requiere IP estática (de pago fuera de Free Tier) |
| HTTPS sin dominio propio | **Sí**, con Caddy + `nip.io` + Let's Encrypt ($0 extra) | Posible, más configuración | Requiere balanceador/SSL de pago para HTTPS |
| Curva de aprendizaje | Baja: consola única, firewall de 4 reglas, Docker Compose | Media-Alta: VCN, IAM, formas ARM, disponibilidad de cuotas | Media: VPC, reglas de firewall, IAM |
| Disponibilidad de la capa gratuita | Créditos garantizados al abrir cuenta | Cuotas ARM frecuentemente agotadas en cuentas nuevas | Disponible, pero con recursos limitados |

**Por qué AWS y no los otros dos:**

1. **Encaje exacto de recursos:** el plan de 2 GB de Lightsail ejecuta cómodamente
   los dos contenedores (`app` y `db`), mientras que la `e2-micro` de GCP (1 GB)
   quedaría corta para MySQL 8.4 junto con la aplicación.
2. **Despliegue reproducible en una sola máquina:** Lightsail ofrece IP estática,
   firewall por puertos y snapshots desde la misma consola, sin tener que
   aprovisionar VPC, subredes, grupos de seguridad ni roles IAM.
3. **Optimización de la capa gratuita:** se descartó deliberadamente el
   *Load Balancer* de Lightsail (~USD 18/mes), que además exige un dominio propio
   para validar el certificado TLS. En su lugar se instaló **Caddy** en la misma
   instancia, que obtiene y renueva un certificado de **Let's Encrypt** de forma
   automática usando un hostname gratuito (`nip.io`), con **coste adicional $0**.
   De este modo los créditos de estudiante rinden aproximadamente el doble.

> **Nota de rigor técnico:** el plan de Lightsail **no pertenece al "Always Free"
> permanente** de AWS; se acoge a los **créditos del AWS Free Tier para cuentas
> nuevas / de estudiante** (USD 100–200 con vigencia limitada). Por eso se
> diseñó la arquitectura para consumir únicamente la instancia y ningún servicio
> de pago adicional. Al agotarse los créditos o expirar la cuenta de estudiante,
> el recurso debe eliminarse o migrarse para evitar cargos.

---

## 2. Arquitectura del ítem gratuito utilizado y evidencias de despliegue

### 2.1 Diagrama de arquitectura

```mermaid
flowchart LR
  U[Usuario / Navegador] -->|HTTPS 443 · HTTP 80→443| DNS[nip.io · DNS gratuito]
  DNS -->|resuelve a 32.198.164.101| IP[IP estática Lightsail]
  IP --> FW[Firewall Lightsail<br/>22 solo IP propia · 80/443 abiertos<br/>3000 y 3306 cerrados]
  FW --> C[Caddy · TLS Let's Encrypt<br/>renovación automática]
  C -->|127.0.0.1:3000| A["Contenedor app<br/>Node 24 Alpine · Express 5<br/>frontend/dist + API REST"]
  A -->|red interna Docker :3306| D["Contenedor db<br/>mysql:8.4"]
  D --> V1[(Volumen datos_mysql)]
  A --> V2[(Volumen fotos_productos)]
```

### 2.2 Componentes y modelo de servicio

| Capa | Tecnología | Función |
|---|---|---|
| Infraestructura (IaaS) | Lightsail Ubuntu LTS, 2 GB RAM, IP estática `32.198.164.101` | Máquina virtual única en la región de despliegue |
| Proxy inverso y TLS | Caddy (instalado en el host) | Termina HTTPS con certificado Let's Encrypt, redirige HTTP→HTTPS, `encode gzip` y `reverse_proxy 127.0.0.1:3000` |
| DNS público | `nip.io` | Resuelve `sistema-informes-aws-32-198-164-101.nip.io` → `32.198.164.101` sin registrar dominio |
| Contenedor `app` | Imagen propia multi-stage (`Dockerfile`, `node:24-alpine`, `USER node`) | Compila el frontend con Vite y sirve `frontend/dist` + API Express en el **mismo origen** (puerto 3000) |
| Contenedor `db` | `mysql:8.4` | Inicializa esquema con `backend/sql/crear.sql` (7 tareas, 5 tablas, 2 vistas) y healthcheck sobre `ganancia_por_dia` |
| Persistencia | Volúmenes Docker `datos_mysql` y `fotos_productos` | Base de datos e imágenes JPG subidas por administración |
| Seguridad | `.env` (`chmod 600`), secretos `openssl rand -hex 32`, `.dockerignore`, firewall, `3306` no publicado | Aislamiento de credenciales y acceso restringido |

**Modelos de servicio aplicados:**

- **IaaS:** instancia virtual Lightsail (sistema operativo gestionado por el usuario, Docker instalado manualmente).
- **Contenedores (Docker Compose):** `app` y `db` orquestados en la misma VM con `depends_on: service_healthy` y `restart: unless-stopped`.
- **PaaS (parcial):** Caddy + Let's Encrypt automatizan la gestión del certificado TLS y la redirección HTTPS sin intervención manual; no se contrata un PaaS de aplicación (Elastic Beanstalk / App Runner).
- **DBaaS:** **no se utiliza**. Se eligió MySQL en contenedor con volumen persistente en lugar de *Amazon RDS* o *Lightsail Managed Database* para no consumir los créditos de la cuenta de estudiante.

### 2.3 Evidencias de despliegue

**Resolución DNS del hostname gratuito:**
```text
$ nslookup sistema-informes-aws-32-198-164-101.nip.io
Name:   sistema-informes-aws-32-198-164-101.nip.io
Address: 32.198.164.101
```

**Certificado TLS emitido automáticamente (`sudo journalctl -u caddy`):**
```text
"msg":"authorization finalized","identifier":"sistema-informes-aws-32-198-164-101.nip.io","authz_status":"valid"
"msg":"validations succeeded; finalizing order"
"msg":"successfully downloaded available certificate chains","count":3
"msg":"certificate obtained successfully","identifier":"sistema-informes-aws-32-198-164-101.nip.io","issuer":"acme-v02.api.letsencrypt.org-directory"
```

**Salud de la API y la base de datos a través de Caddy (verificación externa):**
```text
$ curl -sS -i https://sistema-informes-aws-32-198-164-101.nip.io/api/salud
HTTP/1.1 200 OK
Via: 1.1 Caddy
Content-Type: application/json; charset=utf-8

{"estado":"ok","baseDeDatos":"conectada"}
```

**Página principal, certificado válido y redirección HTTPS:**
```text
HTTPS root: 200 text/html; charset=utf-8 ssl=0
HTTP redirect: 308 -> https://sistema-informes-aws-32-198-164-101.nip.io/
```
(`ssl=0` en `curl` confirma que la cadena de certificados se valida sin errores.)

**Estado de los contenedores (`docker compose ps`):**
```text
app   Up  127.0.0.1:3000->3000/tcp
db    Up (healthy)  3306/tcp, 33060/tcp
```

**Pruebas funcionales ejecutadas contra la URL pública (70/70 OK):**

| Batería | Casos | Resultado |
|---|---|---|
| Frontend y recursos estáticos | `GET /`, título, JS, CSS, fuentes `.woff`, imágenes | 7/7 OK |
| API pública y lecturas | `/api/salud`, `/api/productos`, `/api/productos/:id`, 404s | 6/6 OK |
| Seguridad sin sesión | Rutas protegidas → 401, token falso → 401 | 6/6 OK |
| Registro, ingreso y perfil | 201/400/409/401/200, sin contraseña en la respuesta, rol inicial `trabajador` | 10/10 OK |
| Permisos de trabajador | Accesos de administración → 403 | 3/3 OK |
| Informes (flujo completo) | Crear con precio de BD, duplicado del día, leer, editar, total desactualizado, fecha futura, borrar | 11/11 OK |
| Protección anti-fuerza bruta | 8 intentos fallidos → 429 | 1/1 OK |
| Productos como administración | `/productos/todos`, crear con foto JPG, servir `/subidas`, duplicado, foto inválida, editar, ocultar/mostrar | 11/11 OK |
| Pagos y consultas de administración | Rango `desde/hasta`, pago con total desactualizado → 409, marcar pagado, bloquear edición/borrado, volver a pendiente | 11/11 OK |
| Limpieza de producto de prueba | `DELETE` → 204 y borrado de su foto del volumen → 404 | 2/2 OK |

Además, en el repositorio: `npm test` → **23/23** (Jest/Supertest) y
`npm run build` → compilación de producción correcta.

**Incidencia detectada y resuelta durante el despliegue:** con `mysql:8.4` y
`mysql2@3.27.0`, la autenticación `caching_sha2_password` sin TLS devolvía
`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` en todas las peticiones a la BD. Se añadió
`allowPublicKeyRetrieval: true` en `datosConexion()` (`backend/src/bd.js`),
seguro porque `app` y `db` se comunican por la red interna de Docker y el puerto
`3306` no está publicado. Tras reconstruir `app`, `/api/salud` y el registro de
usuarios respondieron correctamente.

---

## 3. Aprovisionamiento, configuración y despliegue de servicios (Free Tier)

### Paso 1 — Aprovisionar la instancia y el firewall

En consola AWS Lightsail → **Instances → Create instance**: Linux/Unix,
**Ubuntu LTS**, plan de **2 GB RAM**, par de claves SSH descargado y **Static IP**
adjunta. En **Networking → IPv4 Firewall**:

| Puerto | Regla |
|---|---|
| 22 (SSH) | Solo la IP pública del administrador (`Tu_IP/32`) |
| 80, 443 | `All IPv4` (HTTPS y validación del certificado) |
| 3000, 3306 | **Cerrados** al público (la app solo escucha en `127.0.0.1:3000`) |

### Paso 2 — Instalar Docker

```bash
ssh -i ruta/a/tu-llave.pem ubuntu@32.198.164.101
sudo apt update
sudo apt install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
# cerrar sesión SSH y volver a entrar
docker --version && docker compose version
```

### Paso 3 — Obtener el código y configurar secretos

```bash
git clone <URL_DEL_REPOSITORIO>
cd <CARPETA_DEL_REPOSITORIO>
cp .env.example .env
openssl rand -hex 32   # ejecutar 3 veces: JWT_SECRETO, BD_CLAVE, BD_ROOT_CLAVE
nano .env              # pegar los 3 valores distintos, sin comillas
chmod 600 .env
```

`docker-compose.yml` exige las tres variables (`:?...`) y monta
`backend/sql/crear.sql` en `/docker-entrypoint-initdb.d/01-crear.sql`, por lo que
la base se inicializa sola en el primer arranque.

### Paso 4 — Levantar servicios y crear el administrador

```bash
docker compose up -d --build
docker compose ps
curl http://localhost:3000/api/salud
# {"estado":"ok","baseDeDatos":"conectada"}
```

Se crea el perfil desde el navegador y se promueve a administrador:

```bash
docker compose exec app npm run admin -- TU_CEDULA
```

### Paso 5 — Habilitar HTTPS sin dominio (Caddy + `nip.io`)

```bash
# 1) Publicar el contenedor solo en el loopback del host
sed -i 's/- "3000:3000"/- "127.0.0.1:3000:3000"/' docker-compose.yml
docker compose up -d app

# 2) Instalar Caddy desde el repositorio oficial
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy

# 3) Configurar el hostname gratuito (plantilla: deploy/Caddyfile)
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
sistema-informes-aws-32-198-164-101.nip.io {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
EOF
sudo systemctl reload caddy
sudo journalctl -u caddy -n 50 --no-pager
```

Verificación final desde el propio servidor y desde un equipo externo:

```bash
curl -s https://sistema-informes-aws-32-198-164-101.nip.io/api/salud
# {"estado":"ok","baseDeDatos":"conectada"}
```

### Paso 6 — Actualización del despliegue

```bash
cd <CARPETA_DEL_REPOSITORIO>
git pull
docker compose up -d --build
```

> `backend/sql/crear.sql` solo se ejecuta la primera vez que se crea el volumen
> `datos_mysql`; cambios futuros de esquema requieren una migración manual sobre
> `db`. **Nunca** ejecutar `docker compose down -v` (elimina la base y las fotos).

---

## 4. Limitaciones y consideraciones

- **Naturaleza de la capa gratuita:** la instancia se sostiene con créditos del
  AWS Free Tier / cuenta de estudiante, que expiran; conviene configurar una
  alerta de presupuesto y retirar el recurso cuando finalize el proyecto.
- **DNS de terceros:** `nip.io` es un servicio DNS público gratuito pensado para
  pruebas y proyectos, no para producción crítica. Si se adquiere dominio propio,
  basta con cambiar el nombre en `/etc/caddy/Caddyfile` y recargar Caddy.
- **Sin copias de seguridad configuradas** por decisión actual del proyecto;
  para un entorno con datos reales se recomienda `mysqldump` periódico copiado
  fuera de la instancia y snapshots de Lightsail (ver `docs/aws-lightsail.md`).
- **Zona horaria:** el servidor calcula fechas en `America/Bogota`, mientras el
  navegador toma la fecha local del dispositivo.
- **Mantenimiento futuro:** la tabla `intentos` (control de intentos de ingreso)
  crece sin purga automática.

## 5. Referencias

- Guía operativa del proyecto: [`docs/aws-lightsail.md`](./aws-lightsail.md)
- Contrato de la API: [`docs/api.md`](./api.md)
- Plantilla del proxy HTTPS: [`deploy/Caddyfile`](../deploy/Caddyfile)
- Definición de servicios: [`docker-compose.yml`](../docker-compose.yml) y [`Dockerfile`](../Dockerfile)
- Documentación externa: [AWS Lightsail Load Balancers y certificados](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-tls-ssl-certificates-in-lightsail-https.html), [nip.io](https://nip.io), [Let's Encrypt](https://letsencrypt.org)
