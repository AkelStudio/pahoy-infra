# Documento de Requisitos

## Introducción

Esta funcionalidad integra una Hosted Zone existente de Route 53 en el proyecto CDK e incorpora un registro DNS que asocia el subdominio `api.pahoy.online` con el entorno de Elastic Beanstalk. La Hosted Zone ya existe en la cuenta de AWS y debe importarse (no recrearse) en el código CDK.

## Glosario

- **DNS_Construct**: Construct de CDK responsable de importar la Hosted Zone existente y crear los registros DNS necesarios.
- **Hosted_Zone**: La zona DNS pública `pahoy.online` ya existente en Route 53 con ID `Z028586932K1LAHMW95VE`.
- **EB_Environment**: El entorno de Elastic Beanstalk SingleInstance (`pahoy-env`) que sirve la API de PaHoy.
- **CNAME_Record**: Registro DNS de tipo CNAME que mapea un subdominio a la URL del entorno de Elastic Beanstalk.
- **Stack**: La stack principal de CDK (`PaHoyInfraStack`) que orquesta todos los constructs de infraestructura.

## Requisitos

### Requisito 1: Importar Hosted Zone existente

**User Story:** Como desarrollador de infraestructura, quiero importar la Hosted Zone existente de Route 53 en el proyecto CDK, para que pueda gestionar registros DNS como código sin recrear la zona.

#### Criterios de Aceptación

1. THE DNS_Construct SHALL importar la Hosted_Zone existente utilizando el ID `Z028586932K1LAHMW95VE` y el nombre de zona `pahoy.online`.
2. THE DNS_Construct SHALL utilizar el método `HostedZone.fromHostedZoneAttributes` para referenciar la Hosted_Zone sin crear una nueva.
3. THE DNS_Construct SHALL exponer la referencia a la Hosted_Zone importada como propiedad pública de solo lectura con nombre `hostedZone` y tipo `IHostedZone`.
4. THE DNS_Construct SHALL seguir el patrón de constructs del proyecto, aceptando un `scope` y un `id` como parámetros del constructor.

### Requisito 2: Crear registro CNAME para el subdominio api

**User Story:** Como desarrollador de infraestructura, quiero crear un registro DNS que apunte `api.pahoy.online` al entorno de Elastic Beanstalk, para que la API sea accesible mediante un dominio personalizado.

#### Criterios de Aceptación

1. THE DNS_Construct SHALL crear un CNAME_Record en la Hosted_Zone del dominio `pahoy.online` con el nombre de registro `api`.
2. THE DNS_Construct SHALL apuntar el CNAME_Record al endpoint URL del EB_Environment (atributo EndpointURL del CfnEnvironment).
3. THE DNS_Construct SHALL configurar el CNAME_Record con un TTL de 300 segundos.
4. THE DNS_Construct SHALL recibir la URL del EB_Environment como parámetro de entrada del construct.
5. IF la URL del EB_Environment proporcionada es una cadena vacía o no definida, THEN THE DNS_Construct SHALL lanzar un error indicando que la URL del entorno es requerida.

### Requisito 3: Integrar el DNS Construct en el Stack principal

**User Story:** Como desarrollador de infraestructura, quiero que el construct de DNS se integre en el stack principal siguiendo el patrón existente del proyecto, para mantener la consistencia arquitectónica.

#### Criterios de Aceptación

1. THE Stack SHALL instanciar el DNS_Construct después del ElasticBeanstalk construct y antes del GitHubOidc construct, almacenándolo en una propiedad `public readonly dns` de tipo `PaHoyDnsConstruct`.
2. THE Stack SHALL pasar el atributo `endpointUrl` del CfnEnvironment de ElasticBeanstalk al DNS_Construct como prop de entrada.
3. THE Stack SHALL exportar la URL del subdominio `api.pahoy.online` como CfnOutput con logical ID `PaHoyApiDomainUrl`.
4. THE DNS_Construct SHALL nombrarse `PaHoyDnsConstruct` como clase exportada e instanciarse con el construct ID `'Dns'`, consistente con el patrón de los demás constructs del proyecto.
5. THE Stack SHALL importar `PaHoyDnsConstruct` desde `'./constructs/dns'` siguiendo el patrón de importación de los demás constructs.

### Requisito 4: Estructura del construct DNS

**User Story:** Como desarrollador de infraestructura, quiero que el construct DNS siga las convenciones del proyecto existente, para facilitar el mantenimiento y la comprensión del código.

#### Criterios de Aceptación

1. THE DNS_Construct SHALL residir en el archivo `lib/constructs/dns.ts` siguiendo la estructura de directorios del proyecto.
2. THE DNS_Construct SHALL exportar una clase llamada `PaHoyDnsConstruct` que extienda `Construct` (de `constructs`) y una interfaz `PaHoyDnsProps` que defina sus propiedades de entrada.
3. THE DNS_Construct SHALL definir en `PaHoyDnsProps` la propiedad `environmentUrl` de tipo `string` como parámetro requerido, representando la URL del endpoint del EB_Environment.
4. THE DNS_Construct SHALL implementar un constructor con la firma `(scope: Construct, id: string, props: PaHoyDnsProps)`.
5. THE DNS_Construct SHALL utilizar los módulos `aws-cdk-lib/aws-route53` y `aws-cdk-lib/aws-route53-targets` para la configuración DNS.
6. THE DNS_Construct SHALL exponer como propiedades `public readonly` los recursos de Route 53 creados (hosted zone y registros) para que otros constructs puedan referenciarlos.
7. IF la propiedad `environmentUrl` es una cadena vacía o compuesta solo por espacios en blanco, THEN THE DNS_Construct SHALL lanzar un `Error` con un mensaje que indique que la URL del environment es requerida.
