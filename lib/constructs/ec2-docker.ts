import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

/** us-east-1 ID for com.amazonaws.global.cloudfront.origin-facing. */
export const CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST_ID = 'pl-3b927c52';

export interface PaHoyEc2DockerProps {
  readonly vpc: ec2.IVpc;
  readonly environment: 'development' | 'production';
  /** RDS security group that must accept :5432 from the instance. */
  readonly dbSecurityGroup: ec2.ISecurityGroup;
  /** RDS-managed secret holding username/password/host/port/dbname. */
  readonly dbSecret: secretsmanager.ISecret;
  /** Private media bucket granted to the instance role. */
  readonly mediaBucket: s3.IBucket;
  readonly apiRepository: ecr.IRepository;
  readonly gatewayRepository: ecr.IRepository;
  readonly hostedZone: route53.IHostedZone;
  /** Instance type (default: t3.micro x86_64). */
  readonly instanceType?: ec2.InstanceType;
  /** Route 53 label for the stable CloudFront origin (default: 'origin'). */
  readonly originSubdomain?: string;
  /** CloudFront origin-facing managed prefix list ID (default: us-east-1). */
  readonly cloudFrontPrefixListId?: string;
  /** SSM parameter path prefix (default: '/pahoy/dev'). */
  readonly ssmPrefix?: string;
  /** CORS allow-list injected into the API/gateway environment. */
  readonly corsOrigins?: string;
  /** `/opt/pahoy/docker-compose.yml` contents (rendered at synth time). */
  readonly dockerCompose: string;
  /** `/opt/pahoy/nginx.conf` contents (rendered at synth time). */
  readonly nginxConf: string;
}

const DEFAULT_CORS_ORIGINS =
  'https://app.pahoy.online,https://localhost,capacitor://localhost,http://localhost:5173';

/**
 * PaHoyEc2DockerConstruct — single EC2 host running the backend via Docker Compose.
 *
 * Replaces Elastic Beanstalk (decision D1):
 * - AL2023 x86_64 t3.micro in a public subnet with a stable EIP.
 * - Inbound :80 only from CloudFront's origin-facing prefix list; no SSH.
 * - Instance role for SSM Session Manager, ECR pull, SSM SecureStrings, the RDS
 *   secret and the media bucket.
 * - `origin.pahoy.online` A record pointing at the EIP (CloudFront origin).
 * - User-data installs Docker + Compose v2, generates/stores JWT and TOTP
 *   secrets, assembles `DATABASE_URL` from the RDS secret, and boots the stack.
 */
export class PaHoyEc2DockerConstruct extends Construct {
  public readonly instance: ec2.Instance;
  public readonly role: iam.Role;
  public readonly securityGroup: ec2.SecurityGroup;
  public readonly elasticIp: ec2.CfnEIP;
  public readonly originDomainName: string;

  constructor(scope: Construct, id: string, props: PaHoyEc2DockerProps) {
    super(scope, id);

    const stack = cdk.Stack.of(this);
    const originSubdomain = props.originSubdomain ?? 'origin';
    const cloudFrontPrefixListId =
      props.cloudFrontPrefixListId ?? CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST_ID;
    const ssmPrefix = props.ssmPrefix ?? '/pahoy/dev';
    const corsOrigins = props.corsOrigins ?? DEFAULT_CORS_ORIGINS;

    this.originDomainName = `${originSubdomain}.${props.hostedZone.zoneName}`;

    // --- Security groups ---
    this.securityGroup = new ec2.SecurityGroup(this, 'InstanceSecurityGroup', {
      vpc: props.vpc,
      description: 'Security group for the PaHoy Docker host',
      allowAllOutbound: true,
    });

    // Only CloudFront origin-facing servers may reach the reverse proxy.
    this.securityGroup.addIngressRule(
      ec2.Peer.prefixList(cloudFrontPrefixListId),
      ec2.Port.tcp(80),
      'Allow HTTP from CloudFront origin-facing servers',
    );

    // The app must reach RDS; the old Elastic Beanstalk construct owned this rule.
    props.dbSecurityGroup.addIngressRule(
      this.securityGroup,
      ec2.Port.tcp(5432),
      'Allow the PaHoy Docker host to reach RDS PostgreSQL',
    );

    // --- Instance role ---
    this.role = new iam.Role(this, 'InstanceRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      description: 'IAM role for the PaHoy Docker host',
    });
    this.role.addManagedPolicy(
      iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore'),
    );

    this.role.addToPolicy(
      new iam.PolicyStatement({
        sid: 'EcrAuth',
        actions: ['ecr:GetAuthorizationToken'],
        resources: ['*'],
      }),
    );
    this.role.addToPolicy(
      new iam.PolicyStatement({
        sid: 'EcrPullImages',
        actions: [
          'ecr:BatchCheckLayerAvailability',
          'ecr:BatchGetImage',
          'ecr:GetDownloadUrlForLayer',
        ],
        resources: [
          props.apiRepository.repositoryArn,
          props.gatewayRepository.repositoryArn,
        ],
      }),
    );
    this.role.addToPolicy(
      new iam.PolicyStatement({
        sid: 'BootstrapSecrets',
        actions: [
          'ssm:GetParameter',
          'ssm:GetParameters',
          'ssm:PutParameter',
        ],
        resources: [
          `arn:${stack.partition}:ssm:${stack.region}:${stack.account}:parameter${ssmPrefix}/*`,
        ],
      }),
    );
    this.role.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ReadDatabaseSecret',
        actions: ['secretsmanager:GetSecretValue', 'secretsmanager:DescribeSecret'],
        resources: [props.dbSecret.secretArn],
      }),
    );
    props.mediaBucket.grantReadWrite(this.role);

    // --- User data ---
    const composeB64 = Buffer.from(props.dockerCompose, 'utf8').toString('base64');
    const nginxB64 = Buffer.from(props.nginxConf, 'utf8').toString('base64');

    const userData = ec2.UserData.forLinux();
    userData.addCommands(
      'set -euo pipefail',
      'exec > >(tee -a /var/log/pahoy-bootstrap.log) 2>&1',
      'echo "=== PaHoy bootstrap started at $(date -Is) ==="',
      `REGION="${stack.region}"`,
      `AWS_ACCOUNT="${stack.account}"`,
      `SSM_PREFIX="${ssmPrefix}"`,
      `DB_SECRET_ARN="${props.dbSecret.secretArn}"`,
      `S3_BUCKET="${props.mediaBucket.bucketName}"`,
      `API_IMAGE="${props.apiRepository.repositoryUri}:latest"`,
      `GATEWAY_IMAGE="${props.gatewayRepository.repositoryUri}:latest"`,
      `CORS_ORIGINS="${corsOrigins}"`,
      '',
      '# --- Docker engine + Compose v2 (AL2023 docker package ships no plugin) ---',
      '# AL2023 already ships curl via curl-minimal; installing `curl` conflicts.',
      'dnf install -y docker jq openssl',
      'systemctl enable --now docker',
      'if ! docker compose version >/dev/null 2>&1; then',
      '  COMPOSE_VERSION="v2.32.4"',
      '  mkdir -p /usr/libexec/docker/cli-plugins',
      '  curl -fsSL "https://github.com/docker/compose/releases/download/$COMPOSE_VERSION/docker-compose-linux-x86_64" -o /usr/libexec/docker/cli-plugins/docker-compose',
      '  chmod +x /usr/libexec/docker/cli-plugins/docker-compose',
      'fi',
      '',
      '# --- Swap (dev: t3.micro has 1 GiB RAM; swap is cheap insurance) ---',
      'if [ ! -f /swapfile ]; then',
      '  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048',
      '  chmod 600 /swapfile',
      '  mkswap /swapfile',
      '  swapon /swapfile',
      '  grep -q "/swapfile" /etc/fstab || echo "/swapfile none swap sw 0 0" >> /etc/fstab',
      'fi',
      '',
      '# --- Deployment assets ---',
      'mkdir -p /opt/pahoy',
      `echo '${nginxB64}' | base64 -d > /opt/pahoy/nginx.conf`,
      `echo '${composeB64}' | base64 -d > /opt/pahoy/docker-compose.yml`,
      '',
      '# --- Secrets: generated once, stored in SSM SecureStrings ---',
      'JWT_SECRET="$(aws ssm get-parameter --region "$REGION" --name "$SSM_PREFIX/jwt-secret" --with-decryption --query Parameter.Value --output text 2>/dev/null || true)"',
      'if [ -z "$JWT_SECRET" ]; then',
      '  JWT_SECRET="$(openssl rand -base64 48 | tr -d \'\\n\')"',
      '  aws ssm put-parameter --region "$REGION" --name "$SSM_PREFIX/jwt-secret" --type SecureString --value "$JWT_SECRET" --overwrite >/dev/null',
      'fi',
      'TOTP_SECRET="$(aws ssm get-parameter --region "$REGION" --name "$SSM_PREFIX/totp-encryption-key" --with-decryption --query Parameter.Value --output text 2>/dev/null || true)"',
      'if [ -z "$TOTP_SECRET" ]; then',
      '  TOTP_SECRET="$(openssl rand -base64 48 | tr -d \'\\n\')"',
      '  aws ssm put-parameter --region "$REGION" --name "$SSM_PREFIX/totp-encryption-key" --type SecureString --value "$TOTP_SECRET" --overwrite >/dev/null',
      'fi',
      '',
      '# --- S3 credentials created by the stack (SSM SecureStrings) ---',
      'S3_ACCESS_KEY_ID="$(aws ssm get-parameter --region "$REGION" --name "$SSM_PREFIX/s3-access-key-id" --with-decryption --query Parameter.Value --output text)"',
      'S3_SECRET_ACCESS_KEY="$(aws ssm get-parameter --region "$REGION" --name "$SSM_PREFIX/s3-secret-access-key" --with-decryption --query Parameter.Value --output text)"',
      '',
      '# --- Assemble DATABASE_URL from the RDS-managed secret (D4) ---',
      'DB_SECRET_JSON="$(aws secretsmanager get-secret-value --region "$REGION" --secret-id "$DB_SECRET_ARN" --query SecretString --output text)"',
      'DB_USER="$(jq -r \'.username\' <<<"$DB_SECRET_JSON")"',
      'DB_PASS="$(jq -r \'.password\' <<<"$DB_SECRET_JSON")"',
      'DB_HOST="$(jq -r \'.host\' <<<"$DB_SECRET_JSON")"',
      'DB_PORT="$(jq -r \'.port // 5432\' <<<"$DB_SECRET_JSON")"',
      'DB_NAME="$(jq -r \'.dbname // "pahoy"\' <<<"$DB_SECRET_JSON")"',
      'DB_PASS_ENC="$(jq -rn --arg v "$DB_PASS" \'$v|@uri\')"',
      '# RDS enforces TLS. The pg driver adapter does not enable SSL by default,',
      '# and pg-connection-string v3 treats `require` as verify-full (which fails',
      '# on the RDS self-signed chain), so `no-verify` encrypts without pinning.',
      'DATABASE_URL="postgresql://$DB_USER:$DB_PASS_ENC@$DB_HOST:$DB_PORT/$DB_NAME?schema=public&sslmode=no-verify"',
      '',
      '# --- Compose .env ---',
      'cat > /opt/pahoy/.env <<PAHOY_ENV',
      'NODE_ENV=production',
      'PORT=4000',
      'GATEWAY_PORT=4001',
      'LOG_LEVEL=info',
      'REDIS_URL=redis://redis:6379',
      'S3_ENDPOINT=https://s3.us-east-1.amazonaws.com',
      'S3_PUBLIC_ENDPOINT=https://s3.us-east-1.amazonaws.com',
      'S3_REGION=us-east-1',
      'S3_BUCKET=$S3_BUCKET',
      'CORS_ORIGINS=$CORS_ORIGINS',
      'API_IMAGE=$API_IMAGE',
      'GATEWAY_IMAGE=$GATEWAY_IMAGE',
      'DATABASE_URL=$DATABASE_URL',
      'JWT_SECRET=$JWT_SECRET',
      'TOTP_ENCRYPTION_KEY=$TOTP_SECRET',
      'S3_ACCESS_KEY_ID=$S3_ACCESS_KEY_ID',
      'S3_SECRET_ACCESS_KEY=$S3_SECRET_ACCESS_KEY',
      'PAHOY_ENV',
      '',
      '# --- systemd unit: bring the stack up (self-heals on reboot/replacement) ---',
      "cat > /etc/systemd/system/pahoy-compose.service <<'PAHOY_UNIT'",
      '[Unit]',
      'Description=PaHoy docker compose stack',
      'Requires=docker.service',
      'After=docker.service network-online.target',
      '[Service]',
      'Type=oneshot',
      'RemainAfterExit=yes',
      'WorkingDirectory=/opt/pahoy',
      `ExecStartPre=-/bin/sh -c 'aws ecr get-login-password --region ${stack.region} | /usr/bin/docker login --username AWS --password-stdin ${stack.account}.dkr.ecr.${stack.region}.amazonaws.com'`,
      'ExecStart=/usr/bin/docker compose --env-file /opt/pahoy/.env up -d --remove-orphans',
      'ExecStop=/usr/bin/docker compose down',
      '[Install]',
      'WantedBy=multi-user.target',
      'PAHOY_UNIT',
      '',
      '# --- Pull and start (non-fatal: images may not exist until CI pushes them) ---',
      'aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$AWS_ACCOUNT.dkr.ecr.$REGION.amazonaws.com"',
      'systemctl daemon-reload',
      'systemctl enable pahoy-compose.service',
      'systemctl start pahoy-compose.service || echo "pahoy-compose not started yet (images pending); CI will start the stack"',
      'echo "=== PaHoy bootstrap finished at $(date -Is) ==="',
    );

    // --- Instance + stable EIP ---
    this.instance = new ec2.Instance(this, 'PaHoyInstance', {
      vpc: props.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      instanceType:
        props.instanceType ??
        ec2.InstanceType.of(ec2.InstanceClass.T3, ec2.InstanceSize.MICRO),
      machineImage: ec2.MachineImage.latestAmazonLinux2023({
        cpuType: ec2.AmazonLinuxCpuType.X86_64,
      }),
      securityGroup: this.securityGroup,
      role: this.role,
      associatePublicIpAddress: true,
      requireImdsv2: true,
      userData,
      blockDevices: [
        {
          deviceName: '/dev/xvda',
          volume: ec2.BlockDeviceVolume.ebs(20, {
            volumeType: ec2.EbsDeviceVolumeType.GP3,
          }),
        },
      ],
    });

    this.elasticIp = new ec2.CfnEIP(this, 'PaHoyElasticIp', {
      domain: 'vpc',
      instanceId: this.instance.instanceId,
    });

    // --- Stable CloudFront origin ---
    new route53.ARecord(this, 'OriginARecord', {
      zone: props.hostedZone,
      recordName: originSubdomain,
      target: route53.RecordTarget.fromIpAddresses(this.elasticIp.attrPublicIp),
      comment: 'Stable CloudFront origin for the PaHoy API',
    });

    cdk.Tags.of(this).add('Project', 'PaHoy');
    cdk.Tags.of(this).add('Component', 'EC2-Docker');
  }
}
