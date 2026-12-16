import GUI from 'three/addons/libs/lil-gui.module.min.js';

export function createSettingsGUI(settingsCtrl, onReloadNeeded) {
  const { state, notify, applyPreset } = settingsCtrl;
  const gui = new GUI({ title: 'Grafik & Ljud (G)', width: 310 });

  // Closed by default so view stays unobstructed; completely hidden in screenshot mode
  gui.close();
  if (state.isShotMode) {
    gui.hide();
  }

  const controllers = [];

  function track(ctrl) {
    controllers.push(ctrl);
    return ctrl;
  }

  function refreshAll() {
    for (const c of controllers) c.updateDisplay();
  }

  // 1. Allmänt
  const fGeneral = gui.addFolder('Allmänt');
  track(
    fGeneral
      .add(state, 'preset', ['Ultra', 'Hög', 'Medel', 'Låg'])
      .name('Förinställning')
      .onChange((v) => {
        applyPreset(v);
        refreshAll();
        onReloadNeeded('Bytte förinställning. Texturer/löv kräver omladdning om de ändrats.');
      })
  );
  track(
    fGeneral
      .add(state, 'renderScale', 0.5, 2.0, 0.05)
      .name('Renderskala')
      .onChange(() => notify('renderScale'))
  );
  track(
    fGeneral
      .add(state, 'fov', 38, 72, 1)
      .name('Synfält (FOV)')
      .onChange(() => notify('fov'))
  );
  track(
    fGeneral
      .add(state, 'showFps')
      .name('Visa FPS')
      .onChange(() => notify('showFps'))
  );
  track(
    fGeneral
      .add(state, 'adaptiveResolution')
      .name('Automatisk upplösning')
      .onChange(() => notify('adaptiveResolution'))
  );
  track(
    fGeneral
      .add(state, 'fpsCap', { '30 FPS': 30, '60 FPS': 60, Obegränsad: 0 })
      .name('Max bildfrekvens')
      .onChange(() => notify('fpsCap'))
  );

  // 2. Skuggor & Ljus
  const fLight = gui.addFolder('Skuggor & Ljus');
  track(
    fLight
      .add(state, 'shadowSize', [1024, 2048, 4096])
      .name('Skuggupplösning')
      .onChange(() => notify('shadowSize'))
  );
  track(
    fLight
      .add(state, 'shadowRange', 25, 85, 1)
      .name('Skuggavstånd (m)')
      .onChange(() => notify('shadowRange'))
  );
  track(
    fLight
      .add(state, 'shadowSoftness', 0.2, 2.5, 0.1)
      .name('Skuggmjukhet')
      .onChange(() => notify('shadowSoftness'))
  );
  track(
    fLight
      .add(state, 'exposure', 0.7, 1.7, 0.02)
      .name('Exponering')
      .onChange(() => notify('exposure'))
  );
  track(
    fLight
      .add(state, 'sunElevation', 2.0, 12.0, 0.25)
      .name('Solhöjd (°)')
      .onChange(() => notify('sunElevation'))
  );
  track(
    fLight
      .add(state, 'sunAzimuth', 285, 340, 1)
      .name('Solriktning NV (°)')
      .onChange(() => notify('sunAzimuth'))
  );
  track(
    fLight
      .add(state, 'hemiIntensity', 0.3, 1.6, 0.05)
      .name('Himmelsljus')
      .onChange(() => notify('hemiIntensity'))
  );
  track(
    fLight
      .add(state, 'windowGlow', 0.0, 2.5, 0.05)
      .name('Fönsterglöd')
      .onChange(() => notify('windowGlow'))
  );
  track(
    fLight
      .add(state, 'lampIntensity', 0.0, 2.5, 0.05)
      .name('Lyktstyrka')
      .onChange(() => notify('lampIntensity'))
  );

  // 3. Tecknad Skiss & Penseldrag
  const fPost = gui.addFolder('Tecknad Skiss & Penseldrag');
  track(
    fPost
      .add(state, 'lineStrength', 0.2, 2.2, 0.05)
      .name('Konturstyrka (tusch/blyerts)')
      .onChange(() => notify('lineStrength'))
  );
  track(
    fPost
      .add(state, 'boilEnabled')
      .name('Kokande linjer (Boiling)')
      .onChange(() => notify('boilEnabled'))
  );
  track(
    fPost
      .add(state, 'boilFps', 1, 14, 1)
      .name('Omritningstakt (FPS)')
      .onChange(() => notify('boilFps'))
  );
  track(
    fPost
      .add(state, 'boilAmplitude', 0.0, 3.6, 0.05)
      .name('Kok-amplitud (px)')
      .onChange(() => notify('boilAmplitude'))
  );
  track(
    fPost
      .add(state, 'hatchStrength', 0.2, 1.8, 0.05)
      .name('Penselsvärta')
      .onChange(() => notify('hatchStrength'))
  );
  track(
    fPost
      .add(state, 'hatchDensity', 0.5, 1.8, 0.05)
      .name('Penseltäthet')
      .onChange(() => notify('hatchDensity'))
  );
  track(
    fPost
      .add(state, 'paperGrain', 0.0, 0.75, 0.02)
      .name('Papperskorn (ritpapper)')
      .onChange(() => notify('paperGrain'))
  );
  track(
    fPost
      .add(state, 'distanceFade', 0.2, 2.0, 0.05)
      .name('Avståndstoning (dimma)')
      .onChange(() => notify('distanceFade'))
  );
  track(
    fPost
      .add(state, 'aoEnabled')
      .name('Kontaktskuggor (GTAO)')
      .onChange(() => notify('aoEnabled'))
  );
  track(
    fPost
      .add(state, 'aoStrength', 0.5, 3.0, 0.05)
      .name('AO-styrka')
      .onChange(() => notify('aoStrength'))
  );
  track(
    fPost
      .add(state, 'dofEnabled')
      .name('Skärpedjup (fotoläge)')
      .onChange(() => notify('dofEnabled'))
  );

  // 4. Atmosfär, Vatten & Värld
  const fAtmo = gui.addFolder('Atmosfär & Vatten');
  track(
    fAtmo
      .add(state, 'fogDensity', 0.0, 0.012, 0.0002)
      .name('Dis-täthet')
      .onChange(() => notify('fogDensity'))
  );
  track(
    fAtmo
      .add(state, 'pollenEnabled')
      .name('Sommarpollen')
      .onChange(() => notify('pollenEnabled'))
  );
  track(
    fAtmo
      .add(state, 'waterWaveHeight', 0.2, 2.2, 0.05)
      .name('Våghöjd')
      .onChange(() => notify('waterWaveHeight'))
  );
  track(
    fAtmo
      .add(state, 'waterFlowSpeed', 0.2, 2.5, 0.05)
      .name('Strömhastighet')
      .onChange(() => notify('waterFlowSpeed'))
  );
  track(
    fAtmo
      .add(state, 'waterFoam', 0.0, 2.0, 0.05)
      .name('Skum vid brofäste')
      .onChange(() => notify('waterFoam'))
  );
  track(
    fAtmo
      .add(state, 'textureRes', [512, 1024, 2048])
      .name('Texturer (kräver omladdn.)')
      .onChange(() => {
        notify('textureRes');
        onReloadNeeded('Texturupplösning sparad — ladda om sidan (F5) för att tillämpa.');
      })
  );
  track(
    fAtmo
      .add(state, 'leafDensity', 0.4, 1.0, 0.1)
      .name('Lövtäthet (kräver omladdn.)')
      .onChange(() => {
        notify('leafDensity');
        onReloadNeeded('Lövtäthet sparad — ladda om sidan (F5) för att tillämpa.');
      })
  );

  // 5. Kontroller & Ljud
  const fCtrl = gui.addFolder('Kontroller & Ljud');
  track(
    fCtrl
      .add(state, 'mouseSensitivity', 0.3, 2.5, 0.05)
      .name('Muskänslighet')
      .onChange(() => notify('mouseSensitivity'))
  );
  track(
    fCtrl
      .add(state, 'invertY')
      .name('Invertera Y-axel')
      .onChange(() => notify('invertY'))
  );
  track(
    fCtrl
      .add(state, 'masterVolume', 0.0, 1.0, 0.02)
      .name('Huvudvolym')
      .onChange(() => notify('masterVolume'))
  );
  track(
    fCtrl
      .add(state, 'waterVolume', 0.0, 1.0, 0.02)
      .name('Vattenporl')
      .onChange(() => notify('waterVolume'))
  );
  track(
    fCtrl
      .add(state, 'footstepVolume', 0.0, 1.0, 0.02)
      .name('Fotsteg')
      .onChange(() => notify('footstepVolume'))
  );
  track(
    fCtrl
      .add(state, 'ambienceVolume', 0.0, 1.0, 0.02)
      .name('Sommarambiens')
      .onChange(() => notify('ambienceVolume'))
  );

  // Start all folders closed for tidy presentation
  for (const f of [fGeneral, fLight, fPost, fAtmo, fCtrl]) {
    f.close();
  }

  let visible = !state.isShotMode;
  function toggleVisible() {
    visible = !visible;
    if (visible) gui.show();
    else gui.hide();
  }

  return { gui, toggleVisible };
}
