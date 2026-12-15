// Next 14: the client SDK is loaded from this file. On Next 15.3+ move it to instrumentation-client.ts.
import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./sentry.shared";

Sentry.init({ ...sentryOptions });
