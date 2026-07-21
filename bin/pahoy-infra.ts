#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';

const app = new cdk.App();

const environment = (app.node.tryGetContext('env') as 'development' | 'production') ?? 'development';
const googleClientId = app.node.tryGetContext('googleClientId') ?? process.env.GOOGLE_CLIENT_ID ?? '';

new PaHoyInfraStack(app, 'PaHoyInfraStack', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
  environment,
  googleClientId,
});
