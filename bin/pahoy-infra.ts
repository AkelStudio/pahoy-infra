#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';

const app = new cdk.App();

const environment = (app.node.tryGetContext('env') as 'development' | 'production') ?? 'development';
// const googleClientId = app.node.tryGetContext('googleClientId') ?? process.env.GOOGLE_CLIENT_ID ?? ''; // DISABLED: Cognito removed
const githubOrg = app.node.tryGetContext('githubOrg') ?? process.env.GITHUB_ORG ?? '';
const githubRepo = app.node.tryGetContext('githubRepo') ?? process.env.GITHUB_REPO ?? '';
const githubBranch = app.node.tryGetContext('githubBranch') ?? process.env.GITHUB_BRANCH;
const alertEmail = app.node.tryGetContext('alertEmail') ?? process.env.ALERT_EMAIL ?? '';

new PaHoyInfraStack(app, 'PaHoyInfraStack', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
  environment,
  // googleClientId, // DISABLED: Cognito removed
  githubOrg,
  githubRepo,
  githubBranch,
  alertEmail,
});
