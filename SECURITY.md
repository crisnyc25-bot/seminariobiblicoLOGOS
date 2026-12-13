# Guía de Seguridad y Configuración de Seminario Bíblico Logos (SBL)

Este documento detalla las directrices de seguridad, la clasificación de variables de entorno, los protocolos de remediación para credenciales expuestas y los ejemplos de políticas de seguridad a nivel de fila (Row Level Security - RLS) para la base de datos Supabase.

---

## 1. Clasificación y Manejo de Variables de Entorno

### Variables Privadas (Exclusivas de Servidor / Backend)
Estas variables contienen secretos críticos y **NUNCA** deben incluirse en el frontend, empaquetarse en bundles de cliente (Vite) ni subirse a repositorios de código:

- `SUPABASE_SERVICE_ROLE_KEY`: Llave de administración con permisos de bypass sobre RLS. Solo debe utilizarse en entornos server-side o Edge Functions seguras.
- `GOOGLE_SERVICE_ACCOUNT_KEY`: Credenciales JSON de la cuenta de servicio de Google para integraciones server-to-server (Google Drive).
- `GOOGLE_DRIVE_FOLDER_ID`: ID de la carpeta raíz autorizada en Google Drive para la biblioteca institucional.
- `YOUTUBE_API_KEY`: Clave de Google Cloud para consultar metadatos y listas de reproducción de YouTube Data API v3 exclusivamente desde el servidor (`server.ts`). Nunca debe prefijarse con `VITE_`.

### Variables Públicas de Cliente (`VITE_*`)
Estas variables son empaquetadas por Vite y resultan visibles en el bundle del cliente; deben contener únicamente identificadores públicos o claves de acceso restringidas por RLS:

- `VITE_ACADEMIC_YEAR`: Año académico activo (ej. `2026`).
- `VITE_EMAILJS_SERVICE_ID`: Identificador del servicio en EmailJS.
- `VITE_EMAILJS_TEMPLATE_ID`: Identificador de la plantilla en EmailJS.
- `VITE_EMAILJS_PUBLIC_KEY`: Clave pública de EmailJS para envío desde el cliente.
- `SUPABASE_URL` / `VITE_SUPABASE_URL`: Endpoint HTTPS del proyecto Supabase.
- `VITE_SUPABASE_ANON_KEY`: Clave anónima pública de Supabase con acceso restringido obligatoriamente por políticas RLS.

---

## 2. Protocolo de Remediación y Rotación de Credenciales

### Rotación y Restricción de Clave de API de YouTube (`YOUTUBE_API_KEY`)
1. **Revocación Inmediata**: Cualquier clave de API de YouTube expuesta previamente en el bundle de cliente o texto plano debe revocarse y rotarse en Google Cloud Console.
2. **Generación y Restricciones en Google Cloud Console**:
   - Crear una nueva clave de API en Google Cloud.
   - **Restricción de API**: Configurar la clave para que **únicamente** pueda invocar el servicio **YouTube Data API v3**.
3. **Configuración en Entorno**: Asignar la nueva clave únicamente a `YOUTUBE_API_KEY` en las variables privadas del servidor (nunca `VITE_YOUTUBE_API_KEY`).

### Purga de Secretos y Carpetas Históricas del Historial Git
1. El archivo `.gitignore` debe incluir `.env`, `.env.local`, `.env.*.local`, `*.pem`, `*.key`, `secrets/` y `migrated_prompt_history/`.
2. La carpeta `migrated_prompt_history/` ha sido eliminada del repositorio de trabajo. Si esta carpeta o archivos de prompts históricos existieron en commits anteriores con credenciales, tokens o datos sensibles incrustados, deben ser purgados permanentemente de todo el árbol histórico de Git.
3. Para eliminar de forma permanente del historial de Git cualquier rastro de secretos o carpetas comprometidas, utilice `git-filter-repo` o `BFG Repo-Cleaner`:
   ```bash
   # Eliminar carpetas históricas de todos los commits:
   git-filter-repo --path migrated_prompt_history/ --invert-paths

   # Reemplazar cadenas de texto y credenciales comprometidas:
   git filter-repo --replace-text <(echo "CADENA_DEL_SECRETO==>VALOR_REEMPLAZO")
   ```
4. Forzar el push a las ramas remotas (`git push origin --force --all`) tras verificar la integridad del repositorio.
5. Revocar y reemitir de forma inmediata todas las credenciales que hayan estado expuestas en cualquier momento en el historial.

---

## 3. Ejemplos de Políticas RLS (Row Level Security) para Supabase

> **Nota:** Las políticas productivas y triggers de protección de roles/perfiles se encuentran consolidados en la migración `supabase/migrations/20261128_security_roles_and_rls_hardening.sql` usando el helper `public.is_staff_user(auth.uid())`.

### A. Tabla `profiles`
```sql
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Los estudiantes solo pueden consultar su propio perfil; staff consulta todos
CREATE POLICY "profiles_select_student" ON profiles
  FOR SELECT
  USING (
    auth.uid() = id
    OR public.is_staff_user(auth.uid())
  );

-- Cada usuario puede actualizar datos de contacto propios (campos sensibles protegidos por trigger)
CREATE POLICY "profiles_update" ON profiles
  FOR UPDATE
  USING (
    auth.uid() = id
    OR public.is_staff_user(auth.uid())
  );
```

### B. Tabla `grades`
```sql
ALTER TABLE grades ENABLE ROW LEVEL SECURITY;

CREATE POLICY "grades_select" ON grades
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_staff_user(auth.uid())
  );

CREATE POLICY "grades_modify_teachers" ON grades
  FOR ALL
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));
```

### C. Tabla `payments`
```sql
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "payments_select" ON payments
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_staff_user(auth.uid())
  );

CREATE POLICY "payments_manage_teachers" ON payments
  FOR ALL
  USING (public.is_staff_user(auth.uid()))
  WITH CHECK (public.is_staff_user(auth.uid()));
```

### D. Tabla `attendance`
```sql
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "attendance_select" ON attendance
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_staff_user(auth.uid())
  );

-- Inserción y borrado directo restringido a profesores/administradores;
-- el registro de estudiantes por código QR opera exclusivamente vía función RPC SECURITY DEFINER.
CREATE POLICY "attendance_insert_staff" ON attendance
  FOR INSERT
  WITH CHECK (public.is_staff_user(auth.uid()));

CREATE POLICY "attendance_delete_staff" ON attendance
  FOR DELETE
  USING (public.is_staff_user(auth.uid()));
```

### E. Tabla `announcements`
```sql
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

-- Los usuarios ven comunicados dirigidos a 'all' o dirigidos a su ID específico
CREATE POLICY "announcements_select" ON announcements
  FOR SELECT
  USING (
    target_type = 'all'
    OR target_id = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('teacher', 'admin')
    )
  );

-- Solo profesores y administradores pueden crear o eliminar comunicados
CREATE POLICY "announcements_modify_teachers" ON announcements
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('teacher', 'admin')
    )
  );
```

### F. Tabla `user_progress`
```sql
ALTER TABLE user_progress ENABLE ROW LEVEL SECURITY;

-- Cada usuario lee y actualiza su propio progreso de módulos
CREATE POLICY "user_progress_self" ON user_progress
  FOR ALL
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('teacher', 'admin')
    )
  );
```
