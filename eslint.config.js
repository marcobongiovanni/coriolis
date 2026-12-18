// ============================================================
// Configurazione di ESLint (npm run lint).
//
// Oltre alle regole consigliate fa rispettare le dipendenze tra i
// livelli MVVM e limita l'uso del browser e di Cesium in ogni livello
// (vedi ARCHITECTURE.md).
// ============================================================

import js from "@eslint/js";
import globals from "globals";

// --------------------------------------------------
// Import tra i livelli
// --------------------------------------------------

// Percorsi degli import di ogni livello. "services" comprende le
// interfacce, "services/interfaces" solo quelle.
const LAYER_PATHS = {
    "view/panel": ["**/panel/**"],
    "view/scene": ["**/scene/**"],
    "view/palette": ["**/view/*.js", "**/palette.js"],
    viewmodel: ["**/viewmodel/**"],
    persistence: ["**/persistence/**"],
    model: ["**/model/**"],
    services: ["**/services/**"],
    geometry: ["**/geometry/**"],
    main: ["**/main.js"]
};

// Regola per il livello "layer", che può importare i propri file e i
// livelli "allowed": ogni altro livello è vietato.
function allowImports(layer, allowed) {
    const onlyInterfaces = allowed.includes("services/interfaces");
    const patterns = Object.entries(LAYER_PATHS)
        .filter(([other]) => other !== layer && !allowed.includes(other))
        .map(([other, paths]) => (other === "services" && onlyInterfaces
            ? {
                group: [...paths, "!**/services/interfaces.js"],
                message: `${layer} usa solo le interfacce dei servizi (services/interfaces.js).`
            }
            : { group: paths, message: `${layer} non può importare ${other} (vedi ARCHITECTURE.md).` }));
    return { "no-restricted-imports": ["error", { patterns: patterns }] };
}

// --------------------------------------------------
// Uso del browser
// --------------------------------------------------

// Il modello, il ViewModel, i file e la geometria non toccano il browser:
// sono vietati tutti i suoi nomi globali, anche attraverso globalThis.
const NO_BROWSER = {
    "no-restricted-globals": ["error", ...[...Object.keys(globals.browser), "globalThis"].map((name) => ({
        name: name,
        message: "Non usare il browser fuori da view/, services/ e main.js (vedi ARCHITECTURE.md)."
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
// import dinamici (non visti da no-restricted-imports) e usi di Cesium
// diversi da "Cesium.Nome".
const NO_BYPASS = [
    {
        selector: "ImportExpression",
        message: "Usa gli import statici: quelli dinamici non sono controllati tra i livelli."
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

// Regola che ammette solo i nomi "names" di Cesium.
function allowCesium(names) {
    return {
        "no-restricted-syntax": ["error", ...NO_BYPASS, {
            selector: `MemberExpression[object.name='Cesium']:not([property.name=/^(${names.join("|")})$/])`,
            message: "Questa parte di Cesium non è ammessa in questo livello (vedi ARCHITECTURE.md)."
        }]
    };
}

// Regola di view/scene: tutto Cesium tranne l'orologio.
const NO_CESIUM_CLOCK = {
    "no-restricted-syntax": ["error", ...NO_BYPASS, {
        selector: `MemberExpression[object.name='Cesium'][property.name=/^(${CESIUM_CLOCK.join("|")})$/]`,
        message: "L'orologio di Cesium è ammesso solo in services/ e main.js."
    }, {
        selector: "MemberExpression[property.name='clock']",
        message: "L'orologio di Cesium è ammesso solo in services/ e main.js."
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

    // Livelli dell'applicazione.
    {
        files: ["src/**/*.js"],
        languageOptions: { globals: globals.browser }
    },
    {
        files: ["src/view/*.js"],
        rules: { ...allowImports("view/palette", []), ...allowCesium([...CESIUM_MATH, ...CESIUM_COLOR]) }
    },
    {
        files: ["src/view/panel/**/*.js"],
        rules: {
            ...allowImports("view/panel", ["geometry", "view/palette"]),
            ...allowCesium([...CESIUM_MATH, ...CESIUM_COLOR])
        }
    },
    {
        files: ["src/view/scene/**/*.js"],
        rules: { ...allowImports("view/scene", ["geometry", "view/palette"]), ...NO_CESIUM_CLOCK }
    },
    {
        files: ["src/viewmodel/**/*.js"],
        rules: {
            ...allowImports("viewmodel", ["model", "persistence", "geometry", "services/interfaces"]),
            ...allowCesium(CESIUM_MATH),
            ...NO_BROWSER
        }
    },
    {
        files: ["src/persistence/**/*.js"],
        rules: { ...allowImports("persistence", ["geometry"]), ...allowCesium(CESIUM_MATH), ...NO_BROWSER }
    },
    {
        files: ["src/model/**/*.js"],
        rules: { ...allowImports("model", ["geometry"]), ...allowCesium(CESIUM_MATH), ...NO_BROWSER }
    },
    {
        files: ["src/geometry/**/*.js"],
        rules: { ...allowImports("geometry", []), ...allowCesium(CESIUM_MATH), ...NO_BROWSER }
    },
    {
        files: ["src/services/**/*.js"],
        rules: { ...allowImports("services", []), ...allowCesium([...CESIUM_MATH, ...CESIUM_CLOCK]) }
    },

    // Test, script e configurazioni (Node; i test e2e eseguono anche
    // codice nella pagina).
    {
        files: ["test/**/*.js", "scripts/**/*.mjs", "*.config.js"],
        languageOptions: { globals: globals.node }
    },
    {
        files: ["e2e/**/*.js"],
        languageOptions: { globals: { ...globals.node, ...globals.browser, Cesium: "readonly" } }
    }
];
