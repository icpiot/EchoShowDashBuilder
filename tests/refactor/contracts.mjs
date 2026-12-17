import ts from "typescript";

// Use the exported declaration, even after a type becomes a re-export.
export function contracts() {
  const config = ts.parseJsonConfigFileContent(
    ts.readConfigFile("tsconfig.json", ts.sys.readFile).config, ts.sys, process.cwd(),
  );
  const program = ts.createProgram(config.fileNames, config.options);
  const checker = program.getTypeChecker();
  const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
  const surface = {};
  for (const name of ["dashboard-strategy", "cards"]) {
    const file = program.getSourceFile(`src/${name}.ts`);
    for (let symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(file))) {
      const key = `${name}.${symbol.name}`;
      if (symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      const declaration = symbol.declarations[0];
      if (ts.isInterfaceDeclaration(declaration) || ts.isTypeAliasDeclaration(declaration)) {
        surface[key] = printer.printNode(ts.EmitHint.Unspecified, declaration, declaration.getSourceFile());
      }
    }
  }
  return surface;
}

export function cases(lib) {
  const camera = "camera.entry";
  const lamp = "light.desk";
  const temp = "sensor.temperature";
  const states = Object.fromEntries([camera, lamp, temp].map(entity_id =>
    [entity_id, { entity_id, state: "on", attributes: { friendly_name: entity_id } }]));
  const hass = { states, services: { esphome: { demo_home_show_camera: {} } } };
  const card = { type: "markdown", content: "Example", extra: { untouched: true } };
  const menu = {
    id: "first", label: "First", icon: "", cameras: [camera], lights: [lamp], temperatures: [temp],
    lovelace_card_id: "a", canvas_order: ["card:a", "camera:camera.entry"],
    canvas_layouts: { "camera:camera.entry": { column: 2 } }, content_overflow: "scroll",
  };
  const full = {
    echo_target: "demo", echo_managed: true, kiosk_mode: false,
    camera_layout_mode: "manual", camera_positions: { [camera]: { row: 2, column: 1 } },
    camera_spans: { [camera]: 2 }, camera_person_entities: { [camera]: "binary_sensor.person" },
    menu_statuses: [{ id: "call", label: "Call" }], menu_bar_layout: { columns: 2, rows: 1 },
    menus: [menu, { id: "go", action: "navigate", destination: "/lovelace/0", label: "More" }],
    lovelace_cards: { a: card }, unknown: "retain in builder",
  };
  const inputs = {
    empty: { menus: [], echo_managed: true },
    legacy: { menu: ["cameras", "lights", "temperature"], kiosk_mode: true, echo_managed: true },
    standalone: { ...full, echo_managed: false, active_profile_id: "p",
      saved_profiles: [{ id: "p", name: "Dash", settings: { menus: [menu], unknown: 0 } }] },
    full,
    partial: { ...full, menus: [{ ...menu, layout_mode: "auto", columns: 0,
      lovelace_card_ids: ["missing", "a"], lovelace_card_layouts: { a: { height: 4, width: 6 } } }] },
    navigation: { menus: [{ id: "go", label: "Go", action: "navigate", destination: "//invalid" }] },
    firstRun: { title: "Echo Show Dash Builder" },
  };
  return Object.fromEntries(Object.entries(inputs).map(([name, config]) =>
    [name, lib.generateEchoDashboard(config, hass)]));
}
