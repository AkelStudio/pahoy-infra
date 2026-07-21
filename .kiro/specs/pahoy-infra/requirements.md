# Documento de Requisitos

## Introducción

PaHoy es una aplicación web que requiere infraestructura en AWS administrada con CDK en TypeScript. El objetivo es documentar y expandir la infraestructura actual de manera organizada y escalable, manteniendo la optimización para el Free Tier de AWS durante el desarrollo. La infraestructura cubre cuatro dominios principales: red (VPC), base de datos (RDS PostgreSQL), autenticación (Amazon Cognito) y configuración de salida para integración con otros sistemas.

La infraestructura se despliega como un único CDK Stack (`PaHoyInfraStack`) y debe evolucionar para soportar futuros componentes como backends API, almacenamiento de archivos y entornos diferenciados (desarrollo/producción).

## Glosario

- **Stack**: Unidad de despliegue en AWS CDK que agrupa recursos de CloudFormation relacionados.
- **PaHoyInfraStack**: El stack principal de CDK que contiene toda la infraestructura de PaHoy.
- **VPC**: Virtual Private Cloud — red virtual aislada en AWS donde residen los recursos.
- **Subnet_Publica**: Subred con acceso directo a Internet a través de un Internet Gateway.
- **Subnet_Aislada**: Subred sin acceso a Internet, usada para recursos sensibles como la base de datos.
- **RDS_Instance**: Instancia de base de datos administrada en Amazon RDS.
- **User_Pool**: Pool de usuarios en Amazon Cognito que gestiona registro y autenticación.
- **User_Pool_Client**: Aplicación cliente registrada en el User Pool que permite flujos OAuth.
- **Identity_Provider**: Proveedor de identidad externo (ej. Google) federado con Cognito.
- **Cognito_Domain**: Dominio de Cognito que aloja las páginas de login y los endpoints OAuth.
- **Secret**: Credencial almacenada en AWS Secrets Manager, gestionada automáticamente por RDS.
- **CfnOutput**: Salida de CloudFormation que expone valores del stack para consumo externo.
- **Free_Tier**: Capa gratuita de AWS que limita el uso de ciertos recursos sin incurrir en costos.
- **CDK_Stack**: Equivalente a Stack en el contexto de aws-cdk-lib.
- **Removal_Policy**: Política que determina qué ocurre con un recurso cuando el stack es eliminado.

---

## Requisitos

### Requisito 1: Configuración de Red (VPC)

**User Story:** Como ingeniero de infraestructura, quiero una VPC con subredes correctamente segmentadas, para que los recursos de PaHoy estén aislados de forma segura y con acceso a Internet solo donde sea necesario.

#### Criterios de Aceptación

1. THE PaHoyInfraStack SHALL crear una VPC con exactamente 1 zona de disponibilidad.
2. THE PaHoyInfraStack SHALL configurar la VPC con 0 NAT Gateways para evitar costos del Free Tier.
3. THE PaHoyInfraStack SHALL crear una Subnet_Publica con bloque CIDR /24 dentro de la VPC.
4. THE PaHoyInfraStack SHALL crear una Subnet_Aislada con bloque CIDR /24 dentro de la VPC.
5. IF la VPC no puede ser creada, THEN THE PaHoyInfraStack SHALL lanzar un error de síntesis de CDK con un mensaje descriptivo.

---

### Requisito 2: Base de Datos RDS PostgreSQL

**User Story:** Como desarrollador backend, quiero una instancia de RDS PostgreSQL gestionada, para que la aplicación tenga almacenamiento relacional persistente sin administrar servidores de base de datos.

#### Criterios de Aceptación

1. THE PaHoyInfraStack SHALL crear una RDS_Instance con motor PostgreSQL versión 18.3.
2. THE PaHoyInfraStack SHALL configurar la RDS_Instance con tipo de instancia `t3.micro` para mantenerse en el Free Tier.
3. THE PaHoyInfraStack SHALL alojar la RDS_Instance en la Subnet_Aislada de la VPC.
4. THE PaHoyInfraStack SHALL configurar la RDS_Instance con almacenamiento de 20 GB tipo GP2 sin posibilidad de crecimiento automático más allá de 20 GB.
5. THE PaHoyInfraStack SHALL configurar la RDS_Instance con `multiAz: false` para evitar costos del Free Tier.
6. THE PaHoyInfraStack SHALL crear un Secret en AWS Secrets Manager con el nombre `PaHoyDbCredentials` para las credenciales de la base de datos.
7. THE PaHoyInfraStack SHALL configurar la RDS_Instance con `backupRetention: 0 días` para evitar costos de snapshots.
8. THE PaHoyInfraStack SHALL configurar la RDS_Instance con `Removal_Policy: DESTROY` para facilitar el desarrollo iterativo.
9. WHEN la RDS_Instance es creada exitosamente, THE PaHoyInfraStack SHALL exponer el nombre del Secret como CfnOutput con el identificador `PaHoyDbSecretName`.
10. IF el Secret de la RDS_Instance no existe, THEN THE PaHoyInfraStack SHALL producir el valor literal `'No secret found'` en el CfnOutput `PaHoyDbSecretName`.

---

### Requisito 3: Autenticación con Amazon Cognito User Pool

**User Story:** Como usuario de PaHoy, quiero poder registrarme e iniciar sesión con mi correo electrónico o cuenta de Google, para que el acceso a la aplicación sea seguro y conveniente.

#### Criterios de Aceptación

1. THE PaHoyInfraStack SHALL crear un User_Pool con nombre `pahoy-user-pool`.
2. THE User_Pool SHALL permitir el auto-registro de nuevos usuarios.
3. THE User_Pool SHALL configurar el correo electrónico como único alias de inicio de sesión, deshabilitando el nombre de usuario.
4. THE User_Pool SHALL configurar una política de contraseñas con mínimo 8 caracteres, letras minúsculas, mayúsculas y dígitos requeridos, y símbolos no requeridos.
5. THE User_Pool SHALL habilitar la verificación automática de correo electrónico.
6. THE User_Pool SHALL configurar MFA en modo OPTIONAL con soporte exclusivo para TOTP (aplicación autenticadora), deshabilitando SMS para evitar costos.
7. THE PaHoyInfraStack SHALL crear un Cognito_Domain con prefijo `pahoy-auth-login` asociado al User_Pool.
8. THE PaHoyInfraStack SHALL crear un Identity_Provider de tipo Google con mapeo de atributos: email, givenName y familyName.
9. THE PaHoyInfraStack SHALL crear un User_Pool_Client sin secreto de cliente (`generateSecret: false`).
10. THE User_Pool_Client SHALL soportar los proveedores de identidad COGNITO y GOOGLE.
11. THE User_Pool_Client SHALL configurar el flujo OAuth `authorizationCodeGrant` con scopes EMAIL, OPENID y PROFILE.
12. THE User_Pool_Client SHALL configurar `http://localhost:3000/` como URL de callback y URL de logout por defecto.
13. WHEN la infraestructura es desplegada, THE PaHoyInfraStack SHALL exponer el User Pool ID como CfnOutput con el identificador `PaHoyUserPoolId`.
14. WHEN la infraestructura es desplegada, THE PaHoyInfraStack SHALL exponer el User Pool Client ID como CfnOutput con el identificador `PaHoyUserPoolClientId`.
15. WHEN la infraestructura es desplegada, THE PaHoyInfraStack SHALL exponer la URL del dominio de login como CfnOutput con el identificador `PaHoyLoginDomainUrl`.
16. IF el Identity_Provider Google es creado, THEN THE User_Pool_Client SHALL declarar una dependencia explícita sobre el Identity_Provider para garantizar el orden de creación.
17. THE User_Pool SHALL configurar `Removal_Policy: DESTROY` para facilitar el desarrollo iterativo.

---

### Requisito 4: Gestión de Credenciales del Proveedor Google

**User Story:** Como administrador de infraestructura, quiero que las credenciales de Google OAuth estén referenciadas de forma segura en el stack, para que no queden expuestas en el código fuente del repositorio.

#### Criterios de Aceptación

1. THE PaHoyInfraStack SHALL referenciar el `clientId` de Google como parámetro de CDK o variable de entorno, no como valor literal en el código fuente.
2. THE PaHoyInfraStack SHALL referenciar el `clientSecret` de Google desde un Secret en AWS Secrets Manager, no como valor literal en el código fuente.
3. IF el Secret de Google OAuth no existe en Secrets Manager al momento del despliegue, THEN THE PaHoyInfraStack SHALL lanzar un error de síntesis indicando que el secreto es requerido.

---

### Requisito 5: Configuración de Entornos

**User Story:** Como ingeniero de infraestructura, quiero poder desplegar el stack en diferentes entornos (desarrollo y producción), para que cada entorno tenga la configuración apropiada de seguridad y disponibilidad.

#### Criterios de Aceptación

1. THE PaHoyInfraStack SHALL aceptar un parámetro de entorno (`environment`) con valores válidos: `development` y `production`.
2. WHEN el parámetro `environment` es `production`, THE PaHoyInfraStack SHALL configurar la RDS_Instance con `Removal_Policy: RETAIN`.
3. WHEN el parámetro `environment` es `production`, THE User_Pool SHALL configurar `Removal_Policy: RETAIN`.
4. WHEN el parámetro `environment` es `development`, THE PaHoyInfraStack SHALL configurar la RDS_Instance con `Removal_Policy: DESTROY`.
5. WHEN el parámetro `environment` es `development`, THE User_Pool SHALL configurar `Removal_Policy: DESTROY`.
6. WHEN el parámetro `environment` es `production`, THE PaHoyInfraStack SHALL configurar `backupRetention: 7 días` en la RDS_Instance.

---

### Requisito 6: Escalabilidad y Extensibilidad del Stack

**User Story:** Como arquitecto de software, quiero que la infraestructura esté organizada de forma modular en constructs de CDK, para que sea fácil añadir nuevos componentes (API Gateway, Lambda, S3) en el futuro sin romper la configuración existente.

#### Criterios de Aceptación

1. THE PaHoyInfraStack SHALL organizar los recursos de red en un construct CDK separado e identificable.
2. THE PaHoyInfraStack SHALL organizar los recursos de base de datos en un construct CDK separado e identificable.
3. THE PaHoyInfraStack SHALL organizar los recursos de autenticación en un construct CDK separado e identificable.
4. WHEN un nuevo construct es añadido al stack, THE PaHoyInfraStack SHALL compilar sin errores de TypeScript ejecutando `npx tsc --noEmit`.
5. THE PaHoyInfraStack SHALL exportar los recursos principales (VPC, RDS_Instance, User_Pool) como propiedades públicas del construct para permitir referencias cruzadas.
