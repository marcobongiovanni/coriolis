// ============================================================
// Configurazione di ESLint (npm run lint).
//
// Oltre alle regole consigliate fa rispettare le dipendenze tra i
// livelli MVVM e limita l'uso del browser e di Cesium in ogni livello
// (vedi ARCHITECTURE.md).
// ============================================================

import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// --------------------------------------------------
// Import tra i livelli
// --------------------------------------------------

// Percorsi degli import di ogni livello. "services" comprende le
// interfacce, "services/interfaces" solo quelle.
const LAYER_PATHS = {
    "view/panel": ["**/panel/**"],
    "view/scene": ["**/scene/**"],
    "view/palette": ["**/view/*.ts", "**/palette.ts"],
    viewmodel: ["**/viewmodel/**"],
    persistence: ["**/persistence/**"],
    model: ["**/model/**"],
    services: ["**/services/**"],
    geometry: ["**/geometry/**"],
    main: ["**/main.ts"]
};

// Regola per il livello "layer", che può importare i propri file e i
// livelli "allowed". Dai livelli "typesOnly" può importare solo tipi, con
// "import type". Ogni altro livello è vietato.
function allowImports(layer, allowed, typesOnly = []) {
    const onlyInterfaces = allowed.includes("services/interfaces");
    const patterns = Object.entries(LAYER_PATHS)
        .filter(([other]) => other !== layer && !allowed.includes(other))
        .map(([other, paths]) => (other === "services" && onlyInterfaces
            ? {
                group: [...paths, "!**/services/interfaces.ts"],
                message: `${layer} usa solo le interfacce dei servizi (services/interfaces.ts).`
            }
            : {
                group: paths,
                allowTypeImports: typesOnly.includes(other),
                message: typesOnly.includes(other)
                    ? `${layer} può importare da ${other} solo tipi, con "import type" (vedi ARCHITECTURE.md).`
                    : `${layer} non può importare ${other} (vedi ARCHITECTURE.md).`
            }));
    return { "@typescript-eslint/no-restricted-imports": ["error", { patterns: patterns }] };
}

// --------------------------------------------------
// Uso del browser
// --------------------------------------------------

// Il modello, il ViewModel, i file e la geometria non toccano il browser:
// sono vietati tutti i suoi nomi globali, anche attraverso globalThis.
const NO_BROWSER = {
    "no-restricted-globals": ["error", ...[...Object.keys(globals.browser), "globalThis"].map((name) => ({
        name: name,
        message: "Non usare il browser fuori da view/, services/ e main.ts (vedi ARCHITECTURE.md)."
    }))]
};

// --------------------------------------------------
// Uso di Cesium
// --------------------------------------------------

// Nomi di Cesium ammessi in ogni livello (classi e funzioni matematiche),
// in tutta la vista (colori) e nei servizi (orologio).
const CESIUM_MATH = [
    "Cartesian2", "Cartesian3", "Cartesian4", "Cartographic", "Ellipsoid", "Math",
    "Matrix2", "Matrix3", "Matrix4", "Quaternion", "defined"
];
const CESIUM_COLOR = ["Color"];
const CESIUM_CLOCK = ["Clock", "ClockRange", "ClockStep", "ClockViewModel", "JulianDate"];

// Sintassi vietata in ogni livello, perché aggirerebbe gli altri controlli:
// import dinamici, anche di tipi (non visti da no-restricted-imports), e usi
// di Cesium diversi da "Cesium.Nome".
const NO_BYPASS = [
    {
        selector: "ImportExpression",
        message: "Usa gli import statici: quelli dinamici non sono controllati tra i livelli."
    },
    {
        selector: "TSImportType",
        message: "Usa \"import type\": import(...) non è controllato tra i livelli."
    },
    {
        selector: "ImportDeclaration[source.value='cesium'] > :not(ImportNamespaceSpecifier, Literal)",
        message: 'Importa Cesium con: import * as Cesium from "cesium".'
    },
    {
        selector: "MemberExpression[object.name='Cesium'][computed=true]",
        message: "Usa Cesium.Nome, senza parentesi quadre."
    },
    {
        selector: "VariableDeclarator[init.name='Cesium']",
        message: "Usa Cesium.Nome, senza copiare Cesium in altre variabili."
    }
];

// Regola che ammette solo i nomi "names" di Cesium, nel codice
// (MemberExpression) e nei tipi (TSQualifiedName).
function allowCesium(names) {
    const allowed = `/^(${names.join("|")})$/`;
    return {
        "no-restricted-syntax": ["error", ...NO_BYPASS, ...[
            `MemberExpression[object.name='Cesium']:not([property.name=${allowed}])`,
            `TSQualifiedName[left.name='Cesium']:not([right.name=${allowed}])`
        ].map((selector) => ({
            selector: selector,
            message: "Questa parte di Cesium non è ammessa in questo livello (vedi ARCHITECTURE.md)."
        }))]
    };
}

// Regola di view/scene: tutto Cesium tranne l'orologio.
const NO_CESIUM_CLOCK = {
    "no-restricted-syntax": ["error", ...NO_BYPASS, {
        selector: `MemberExpression[object.name='Cesium'][property.name=/^(${CESIUM_CLOCK.join("|")})$/]`,
        message: "L'orologio di Cesium è ammesso solo in services/ e main.ts."
    }, {
        selector: `TSQualifiedName[left.name='Cesium'][right.name=/^(${CESIUM_CLOCK.join("|")})$/]`,
        message: "L'orologio di Cesium è ammesso solo in services/ e main.ts."
    }, {
        selector: "MemberExpression[property.name='clock']",
        message: "L'orologio di Cesium è ammesso solo in services/ e main.ts."
    }]
};

export default [
    {
        ignores: ["node_modules/", "dist/", "docs/", "test-results/", "playwright-report/"]
    },

    js.configs.recommended,

    {
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "module"
        },
        rules: {
            eqeqeq: "error",
            "no-var": "error",
            "prefer-const": "error",
            "no-unused-vars": ["error", { args: "none" }],
            curly: "error",
            quotes: ["error", "double", { avoidEscape: true, allowTemplateLiterals: true }],
            semi: ["error", "always"]
        }
    },

    // File TypeScript: i nomi non definiti sono segnalati dal controllo dei
    // tipi e quelli non usati da una regola che riconosce anche i tipi.
    {
        files: ["**/*.ts"],
        languageOptions: { parser: tseslint.parser },
        plugins: { "@typescript-eslint": tseslint.plugin },
        rules: {
            "no-undef": "off",
            "no-unused-vars": "off",
            "@typescript-eslint/no-unused-vars": ["error", { args: "none" }],
            // "import { type A }" lascerebbe un import nel codice eseguito.
            "@typescript-eslint/no-import-type-side-effects": "error"
        }
    },

    // Livelli dell'applicazione.
    {
        files: ["src/**/*.ts"],
        languageOptions: { globals: globals.browser }
    },
    {
        files: ["src/view/*.ts"],
        rules: { ...allowImports("view/palette", []), ...allowCesium([...CESIUM_MATH, ...CESIUM_COLOR]) }
    },
    {
        files: ["src/view/panel/**/*.ts"],
        rules: {
            ...allowImports("view/panel", ["geometry", "view/palette"], ["viewmodel"]),
            ...allowCesium([...CESIUM_MATH, ...CESIUM_COLOR])
        }
    },
    {
        files: ["src/view/scene/**/*.ts"],
        rules: { ...allowImports("view/scene", ["geometry", "view/palette"], ["viewmodel"]), ...NO_CESIUM_CLOCK }
    },
    {
        files: ["src/viewmodel/**/*.ts"],
        rules: {
            ...allowImports("viewmodel", ["model", "persistence", "geometry", "services/interfaces"]),
            ...allowCesium(CESIUM_MATH),
            ...NO_BROWSER
        }
    },
    {
        files: ["src/persistence/**/*.ts"],
        rules: { ...allowImports("persistence", ["geometry"]), ...allowCesium(CESIUM_MATH), ...NO_BROWSER }
    },
    {
        files: ["src/model/**/*.ts"],
        rules: { ...allowImports("model", ["geometry"]), ...allowCesium(CESIUM_MATH), ...NO_BROWSER }
    },
    {
        files: ["src/geometry/**/*.ts"],
        rules: { ...allowImports("geometry", []), ...allowCesium(CESIUM_MATH), ...NO_BROWSER }
    },
    {
        files: ["src/services/**/*.ts"],
        rules: { ...allowImports("services", []), ...allowCesium([...CESIUM_MATH, ...CESIUM_CLOCK]) }
    },

    // Test, script e configurazioni (Node; i test e2e eseguono anche
    // codice nella pagina).
    {
        files: ["test/**/*.{js,ts}", "scripts/**/*.mjs", "*.config.js"],
        languageOptions: { globals: globals.node }
    },
    {
        files: ["e2e/**/*.{js,ts}"],
        languageOptions: { globals: { ...globals.node, ...globals.browser, Cesium: "readonly" } }
    }
];
