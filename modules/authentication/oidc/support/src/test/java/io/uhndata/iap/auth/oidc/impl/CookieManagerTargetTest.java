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
package io.uhndata.iap.auth.oidc.impl;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;

import org.apache.sling.auth.oauth_client.spi.LoginCookieManager;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks that the feature pins the OIDC authentication handler to {@link SessionLoginCookieManager} under the name
 * the handler's component gives its cookie manager reference. That reference has no name of its own in the OAuth
 * client, so bnd names it after its constructor parameter, and a new release of the client can change it. The
 * target would then pin nothing, and the handler would end OIDC sessions on the client's own terms.
 *
 * @version $Id$
 */
class CookieManagerTargetTest
{
    private static final String HANDLER_DESCRIPTOR =
        "OSGI-INF/org.apache.sling.auth.oauth_client.impl.OidcAuthenticationHandler.xml";

    private static final Path FEATURE = Path.of("src/main/features/feature.json");

    @Test
    void theFeatureTargetsTheReferenceTheHandlerTakesItsCookieManagerBy() throws Exception
    {
        final List<String> references = cookieManagerReferences();
        assertEquals(1, references.size(), "the handler takes one cookie manager");

        final Matcher target = Pattern.compile("\"([^\"]+)\\.target\"\\s*:\\s*\"\\(component\\.name="
            + Pattern.quote(SessionLoginCookieManager.class.getName()) + "\\)\"")
            .matcher(Files.readString(FEATURE, StandardCharsets.UTF_8));
        assertTrue(target.find(), "the feature pins the handler to the session cookie manager");

        assertEquals(references.get(0), target.group(1),
            "the feature must target the handler's cookie manager reference by the name its descriptor gives it");
    }

    /** The names of the handler's references to a cookie manager, as its component descriptor declares them. */
    private static List<String> cookieManagerReferences() throws Exception
    {
        try (InputStream descriptor =
            CookieManagerTargetTest.class.getClassLoader().getResourceAsStream(HANDLER_DESCRIPTOR)) {
            assertNotNull(descriptor, "the OAuth client describes its authentication handler");
            final DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            final NodeList references = factory.newDocumentBuilder().parse(descriptor)
                .getElementsByTagName("reference");
            return IntStream.range(0, references.getLength())
                .mapToObj(index -> (Element) references.item(index))
                .filter(reference -> LoginCookieManager.class.getName().equals(reference.getAttribute("interface")))
                .map(reference -> reference.getAttribute("name"))
                .collect(Collectors.toList());
        }
    }
}
