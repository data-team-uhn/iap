/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.uhndata.iap.documents.internal;

import java.lang.annotation.Annotation;

/**
 * A shared daemon configuration as Configuration Admin would hand it over, starting from the defaults.
 *
 * @param daemonUrl where the daemon listens
 * @param responseTimeout seconds to wait for the daemon
 * @param daemonToken the daemon's own token
 * @param callbackToken the token the daemon presents on its callback
 * @version $Id$
 * @since 0.1.0
 */
record TestDaemonSettings(String daemonUrl, long responseTimeout, String daemonToken, String callbackToken)
    implements DaemonConnectionConfiguration
{
    /** Every setting at its default, as with no configuration at all. */
    static final TestDaemonSettings DEFAULTS = new TestDaemonSettings(DaemonConnection.DEFAULT_URL,
        DaemonConnection.DEFAULT_RESPONSE_TIMEOUT_SECONDS, "", "");

    TestDaemonSettings withUrl(final String url)
    {
        return new TestDaemonSettings(url, this.responseTimeout, this.daemonToken, this.callbackToken);
    }

    TestDaemonSettings withTimeout(final long seconds)
    {
        return new TestDaemonSettings(this.daemonUrl, seconds, this.daemonToken, this.callbackToken);
    }

    TestDaemonSettings withDaemonToken(final String token)
    {
        return new TestDaemonSettings(this.daemonUrl, this.responseTimeout, token, this.callbackToken);
    }

    TestDaemonSettings withCallbackToken(final String token)
    {
        return new TestDaemonSettings(this.daemonUrl, this.responseTimeout, this.daemonToken, token);
    }

    @Override
    public Class<? extends Annotation> annotationType()
    {
        return DaemonConnectionConfiguration.class;
    }
}
