import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const apiKey = process.env.OPENROUTER_KEY;
const API_KEY = "9be9ad646bb3c2903f476d1909166c65";
const saved = localStorage.getItem("lfmUsername");
let activeUsername = null;
let activeAlbums = null;
if (saved) {
  document.getElementById("lfm-user-input").value = saved;
}
const GRID_SIZE = 5; // 5x5 grid
const TOTAL = GRID_SIZE * GRID_SIZE;
const VINYL_SIZE = 50;

const canvas = document.getElementById('scene');
const clock = new THREE.Clock();

const scene = new THREE.Scene();
scene.background = null;

const camera = new THREE.PerspectiveCamera(
  60,
  (window.innerWidth) / window.innerHeight,
  0.1,
  2000
);

camera.position.set(-125, 35, 225);
camera.lookAt(0, 0, 0);

let musicScribblesEnabled = false;
let showingUserPanel = true;

const scribbleNotes = [];

const renderer = new THREE.WebGLRenderer({ 
  canvas: canvas, 
  antialias: true, 
  alpha: true // enable transparency
});
renderer.setSize(window.innerWidth - 300, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

// Make background fully transparent
renderer.setClearColor(0xf9f7f3, 1);
renderer.setSize(window.innerWidth, window.innerHeight);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enableRotate = true;
controls.enablePan = false;

controls.minDistance = 100; // optional: prevent zooming too close
controls.maxDistance = 450; // optional: limit zoom out
controls.target.set(0, 100, 0); // look at the center of shelves
controls.update();

// ===== SHELVES =====
const textureLoader = new THREE.TextureLoader();
const woodTexture = textureLoader.load('/textures/wood.jpg'); // path to your image

const shelfMaterial = new THREE.MeshStandardMaterial({
  map: woodTexture,
  roughness: 0.8,
  metalness: 0.2
});


const shelfHeight = 10;
const shelfDepth = VINYL_SIZE + 20;
const shelfSpacing = VINYL_SIZE + 20;
const shelves = [];

const rowSpacingY = 0.45;
const rowSpacingZ = 0.6;

for (let row = 0; row < GRID_SIZE; row++) {
  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(GRID_SIZE * (VINYL_SIZE + 20), shelfHeight, VINYL_SIZE + 20),
    shelfMaterial
  );
  shelf.position.x = 0;
  shelf.position.y = (row * shelfSpacing) * rowSpacingY - 20; // Y = bottom of vinyl
  shelf.position.z = ((Math.floor(GRID_SIZE/2) - row) * shelfDepth) * rowSpacingZ;

  shelf.castShadow = true;
  shelf.receiveShadow = true;
  
  scene.add(shelf);
  shelves.push(shelf);
}

const loadBtn = document.getElementById("lfm-load-btn");
const userInput = document.getElementById("lfm-user-input");

loadBtn.addEventListener("click", async () => {
  console.log
  const username = userInput.value.trim();
  if (!username) {
    alert("Please enter a Last.fm username.");
    return;
  }

  activeUsername = username;

  console.log("Loading albums for:", username);

  const albums = await getTopAlbums(username);
  activeAlbums = albums;

  if (!albums.length) {
    alert("No albums found for that user.");
    return;
  }

  // Remove old vinyls
  clearAllVinyls();

  // Create new vinyls
  albums.forEach((album, i) => createVinyl(album, i));

  // Update Username
  updateDataCredit(username);

  // Generate AI Remark
  const profile = await fetchUserProfile(username);
  const avatar = profile.user.image.find(img => img.size === "extralarge")?.["#text"];
  const playcount = profile.user.playcount;

  const remark = await generateAIRemark(username, albums);

  initUserSummary(activeUsername, activeAlbums);

  // Optional: save username
  localStorage.setItem("lfmUsername", username);
});

userInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    loadBtn.click();
  }
});


function updateDataCredit(username) {
  const creditName = document.getElementById("lfm-credit-name");
  const creditLink = document.getElementById("lfm-credit-link");

  creditName.textContent = username;
  creditLink.href = `https://www.last.fm/user/${encodeURIComponent(username)}`;
}


// ===== ALBUMS =====
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let vinyls = [];
let activeVinyl = null; // currently raised vinyl

async function getTopAlbums(username) {
  const url = `https://ws.audioscrobbler.com/2.0/?method=user.gettopalbums&user=${encodeURIComponent(
    username
  )}&api_key=${API_KEY}&format=json&limit=${TOTAL}`;

  try {
    const res = await fetch(url);
    const data = await res.json();
    return data.topalbums?.album || [];
  } catch (err) {
    console.error(err);
    return [];
  }
}

async function fetchUserProfile(username) {
  const res = await fetch(
    `https://ws.audioscrobbler.com/2.0/?method=user.getinfo&user=${username}&api_key=${API_KEY}&format=json`
  );
  return res.json();
}

function createVinyl(album, index) {
  const width = VINYL_SIZE;
  const height = VINYL_SIZE;
  const geometry = new THREE.PlaneGeometry(width, height);
  

  const textureLoader = new THREE.TextureLoader();
  const imgUrl = album.image[3]["#text"] || "https://via.placeholder.com/300";
  
  const material = new THREE.MeshStandardMaterial({
    map: textureLoader.load(imgUrl),
    side: THREE.DoubleSide
  });

  const vinyl = new THREE.Mesh(geometry, material);

  vinyl.castShadow = true;
  vinyl.receiveShadow = true;

  // Grid position
  const row = Math.floor(index / GRID_SIZE);
  const col = index % GRID_SIZE;
  const spacing = VINYL_SIZE + 20;
  vinyl.position.x = (col - 2) * spacing;
  vinyl.position.z = (2 - row) * spacing * rowSpacingZ;
  vinyl.position.y = shelves[row].position.y + shelfHeight / 2 + VINYL_SIZE / 2; // bottom touches shelf

  vinyl.userData = {
    title: album.name,
    artist: album.artist.name,
    plays: album.playcount,
    image: imgUrl,
    rank: album["@attr"]?.rank || "N/A",
    isRaised: false,
    isHovering: false,
    hoverStartTime: 0
  };

  scene.add(vinyl);
  vinyls.push(vinyl);
}

// Initialize vinyls
async function initVinyls() {
  const username = localStorage.getItem("lfmUsername");
  if (!username) return;

  const albums = await getTopAlbums(username);
  albums.forEach((album, i) => createVinyl(album, i));

  updateDataCredit(username);
  generateAIRemark(username, albums);
}

function updateSidePanel(album) {
  const panel = document.getElementById("side-panel");
  const albumImg = document.getElementById("album-image");
  const albumLink = document.getElementById("album-link");

  if (album) {
    panel.classList.add("visible");

    // Update image
    albumImg.src = album.image || "";
    albumImg.alt = `${album.title} cover`;

    // Update text fields
    document.getElementById("album-title").textContent = album.title || "";
    document.getElementById("album-artist").textContent = `Artist: ${album.artist || ""}`;
    document.getElementById("album-plays").textContent = `Plays: ${album.plays || ""}`;
    document.getElementById("album-rank").textContent = `#${album.rank || ""}`;

    // Set Last.fm link (fallback to artist page if no album name)
    if (album.title && album.artist) {
      albumLink.href = `https://www.last.fm/music/${encodeURIComponent(album.artist)}/${encodeURIComponent(album.title)}`;
    } else if (album.artist) {
      albumLink.href = `https://www.last.fm/music/${encodeURIComponent(album.artist)}`;
    } else {
      albumLink.href = "#"; // No valid link
    }

  } else {
    panel.classList.remove("visible");
  }
}

function showUserSummaryPanel({ username, avatar, remark, playcount }) {
  const panel = document.getElementById("user-summary-panel");
  const imgEl = document.getElementById("user-image");
  const imgLink = document.getElementById("user-image-link");

  // Fallback avatar if not set
  imgEl.src = avatar || "https://lastfm.freetls.fastly.net/i/u/avatar170s/818148bf682d429dc215c1705eb27b98.png";

  // Set link to user's Last.fm profile
  imgLink.href = `https://www.last.fm/user/${encodeURIComponent(username)}`;

  document.getElementById("user-name").textContent = username;
  document.getElementById("user-ai-remark").textContent = remark;
  document.getElementById("user-playcount").textContent = `Total scrobbles: ${playcount}`;

  // Show the panel
  panel.classList.add("visible");
}

const userPanel = document.getElementById("user-summary-panel");
const caret = document.getElementById("user-summary-caret");

// Hide panel when clicking outside, show caret
window.addEventListener("click", (e) => {
  if (!userPanel.contains(e.target) && !caret.contains(e.target) && userPanel.classList.contains("visible")) {
    userPanel.classList.remove("visible");
    caret.classList.remove("hidden");
  }
});

// Show panel when clicking caret
caret.addEventListener("click", (e) => {
  e.stopPropagation(); // prevent triggering window click
  userPanel.classList.add("visible");
  caret.classList.add("hidden");
});


// ===== LIGHTING =====
scene.add(new THREE.AmbientLight(0xffffff, 0.01));
const lamp = new THREE.SpotLight(0xfff1e0, 0.2);
lamp.position.set(0, 450, 325);
lamp.angle = Math.PI / 6;
lamp.intensity = 1200.0;
lamp.penumbra = 0.1;
lamp.decay = 0.91;
lamp.distance = 1500;
lamp.target.position.set(0, 100, 0); // point to center of shelves
scene.add(lamp.target);
scene.add(lamp);

lamp.castShadow = true;
lamp.shadow.mapSize.width = 2048;
lamp.shadow.mapSize.height = 2048;
lamp.shadow.bias = -0.001;

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMappingExposure = 1.06; // adjust brightness

// ==== SCRIBBLES ====
const scribbles = [];

function createScribble() {
  const numPoints = Math.floor(Math.random() * 25) + 25; 
  const points = [];

  // Set radius from center so scribbles are far from shelves
  const radius = THREE.MathUtils.randFloat(300, 500); // distance from center
  const angle = Math.random() * Math.PI * 2; // random horizontal rotation
  const height = THREE.MathUtils.randFloat(50, 300); // vary vertical placement

  // Compute base position (circular distribution around shelves)
  const baseX = Math.cos(angle) * radius;
  const baseZ = Math.sin(angle) * radius;
  const baseY = height;

  // Create points around this base position
  for (let i = 0; i < numPoints; i++) {
    const x = baseX + (Math.random() - 0.5) * 50;
    const y = baseY + (Math.random() - 0.5) * 40;
    const z = baseZ + (Math.random() - 0.5) * 50;
    points.push(new THREE.Vector3(x, y, z));
  }

  const curve = new THREE.CatmullRomCurve3(points);
  const divisions = 100;
  const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(divisions));
  geometry.setDrawRange(0, 0);

  const material = new THREE.LineBasicMaterial({
    color: new THREE.Color().setHSL(0, 0, (Math.random() * 0.3) + 0.45),
    transparent: true,
    opacity: 0.0,
  });

  const line = new THREE.Line(geometry, material);
  line.userData = {
    lifetime: THREE.MathUtils.randFloat(2, 4),
    age: 0,
    divisions,
  };

  scene.add(line);
  scribbles.push(line);
}

function updateScribbles(delta) {
  for (let i = scribbles.length - 1; i >= 0; i--) {
    const line = scribbles[i];
    const data = line.userData;
    data.age += delta;

    const progress = data.age / data.lifetime;

    // Animate draw range from 0 → full line
    const visiblePoints = Math.floor(data.divisions * Math.min(progress, 1));
    line.geometry.setDrawRange(0, visiblePoints);

    // Fade in/out
    if (progress < 0.1) {
      line.material.opacity = THREE.MathUtils.lerp(0, 1, progress / 0.1);
    } else if (progress > 0.9) {
      line.material.opacity = THREE.MathUtils.lerp(1, 0, (progress - 0.9) / 0.1);
    } else {
      line.material.opacity = 1;
    }

    // Remove after full lifetime
    if (progress >= 1) {
      scene.remove(line);
      scribbles.splice(i, 1);
    }
  }

  // Keep scribble population
  if (Math.random() < 0.09) createScribble();
}

function updateMusicNotes(delta) {
  for (let i = scribbleNotes.length - 1; i >= 0; i--) {
      const note = scribbleNotes[i];
      note.age += delta;

      const progress = note.age / note.lifetime;

      // Fade in
      if (progress < note.fadeInTime) {
          const t = progress / note.fadeInTime;
          note.lines.forEach(l => l.material.opacity = t);
      }
      // Fade out
      else if (progress > 1 - note.fadeOutTime) {
          const t = (1 - progress) / note.fadeOutTime;
          note.lines.forEach(l => l.material.opacity = Math.max(t, 0));
      }
      else {
          note.lines.forEach(l => l.material.opacity = 1);
      }

      // Move notes upward slightly for motion
      note.group.position.y += delta * 8;

      // Remove when done
      if (progress >= 1) {
          note.lines.forEach(l => l.geometry.dispose());
          scene.remove(note.group);
          scribbleNotes.splice(i, 1);
      }
  }
}




// ===== INTERACTIONS =====

function onMouseMove(event) {
  mouse.x = (event.clientX / (window.innerWidth)) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
}

window.addEventListener("mousemove", onMouseMove);

function onClick(event) {
  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObjects(vinyls);
  

  if (intersects.length > 0) {
    const clickedVinyl = intersects[0].object;

    // If clicking a different vinyl, collapse previous one
    if (activeVinyl && activeVinyl !== clickedVinyl) {
      activeVinyl.userData.isRaised = false;
      activeVinyl.userData.targetY =
        shelves[Math.floor(vinyls.indexOf(activeVinyl) / GRID_SIZE)].position.y +
        shelfHeight / 2 +
        VINYL_SIZE / 2;
    }

    // Toggle clicked vinyl
    const isNowRaised = clickedVinyl.userData.isRaised = !clickedVinyl.userData.isRaised;
    clickedVinyl.userData.targetY = isNowRaised
      ? shelves[Math.floor(vinyls.indexOf(clickedVinyl) / GRID_SIZE)].position.y +
        shelfHeight / 2 +
        VINYL_SIZE / 2 +
        50 // pop-up height
      : shelves[Math.floor(vinyls.indexOf(clickedVinyl) / GRID_SIZE)].position.y +
        shelfHeight / 2 +
        VINYL_SIZE / 2;

    // Update active vinyl
    activeVinyl = isNowRaised ? clickedVinyl : null;

    // Update side panel only if vinyl is raised
    updateSidePanel(isNowRaised ? clickedVinyl.userData : null);

  } else {
    // Clicked outside any vinyl → collapse active vinyl
    if (activeVinyl) {   
      activeVinyl.userData.isRaised = false;
      activeVinyl.userData.targetY =
        shelves[Math.floor(vinyls.indexOf(activeVinyl) / GRID_SIZE)].position.y +
        shelfHeight / 2 +
        VINYL_SIZE / 2;
      activeVinyl = null;
    }
    // Hide panel
    updateSidePanel(null);
  }
}

window.addEventListener("click", onClick);

// ===== ANIMATION =====
function animate() {
  const time = Date.now() * 0.0003;
  
  scene.children.forEach(obj => {
    if (obj.isMesh && obj.geometry.type === "SphereGeometry") {
      obj.position.x += Math.sin(time + obj.id) * 0.02;
      obj.position.y += Math.cos(time + obj.id) * 0.02;
    }
  });
  
  requestAnimationFrame(animate);
  controls.update();
  const delta = clock.getDelta();
  updateScribbles(delta);

  updateMusicNotes(delta);

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObjects(vinyls);

  vinyls.forEach(v => {
    // Reset cursor
    v.userData.isHovering = false;

    // Handle hover flutter (Y-axis rotation)
    if (intersects.includes(v) && !v.userData.isRaised) {
      if (!v.userData.hoverStartTime) {
        v.userData.hoverStartTime = Date.now();
      }
      const elapsed = Date.now() - v.userData.hoverStartTime;
      if (elapsed < 250) {
        v.rotation.y = Math.sin(elapsed * 0.06) * 0.15;
      } else {
        v.rotation.y = 0;
      }
      v.userData.isHovering = true;
      document.body.style.cursor = "pointer";
    } else {
      if (!v.userData.isRaised) v.rotation.y = 0;
    }

    // Smooth rise/fall
    if (v.userData.isRaised || v.userData.targetY !== undefined) {
      const targetY = v.userData.targetY ?? v.position.y;
      v.position.y += (targetY - v.position.y) * 0.1;
      if (Math.abs(targetY - v.position.y) < 0.1) {
        v.position.y = targetY;
        v.userData.targetY = undefined;
      }
    }

    if (!v.userData.isHovering && !intersects.includes(v)) {
      document.body.style.cursor = "default";
      v.userData.hoverStartTime = 0;
    }
  });

  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = (window.innerWidth) / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function addAbstractBlob(color, x, y, z, scale) {
  const geometry = new THREE.SphereGeometry(1, 32, 32);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.15   // VERY soft
  });

  const blob = new THREE.Mesh(geometry, material);
  blob.position.set(x, y, z);
  blob.scale.set(scale, scale, scale); // HUGE soft blob
  scene.add(blob);
}

function clearAllVinyls() {
  vinyls.forEach(v => scene.remove(v));
  vinyls.length = 0;
}

// Create 3 background blobs
addAbstractBlob(0xffaacc, -200, 100, -400, 200);
addAbstractBlob(0xaaccff,  150, -50, -350, 150);
addAbstractBlob(0xffddaa,   50, 200, -500, 180);

// ===== AI REMARK =====

function buildPrompt(username, albums) {
  return `
You are a sarcastic but clever music critic.

A user named "${username}" has the following top 25 albums.

Your task:
- Write ONE short snarky remark (2–3 sentences max)
- Heavily roast their music taste while being witty
- Reference genres, moods, or patterns you notice
- List albums and artists directly
- No emojis and em dashes

Albums:
${albums.map(a =>
  `- ${a.album} by ${a.artist} (${a.tags.join(", ")})`
).join("\n")}
`;
}

async function getAIRemark({ username, albums }) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENROUTER_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": window.location.origin,
      "X-Title": "Vinyl Visualizer"
    },
    body: JSON.stringify({
      model: "liquid/lfm-2.5-1.2b-instruct:free",
      messages: [
        { role: "user", content: buildPrompt(username, albums) }
      ],
      temperature: 0.9,
      max_tokens: 120
    })
  });

  const data = await response.json();
  console.log("🧠 OpenRouter response:", data);

  if (!response.ok) {
    throw new Error(data.error?.message || "OpenRouter failed");
  }

  return data.choices?.[0]?.message?.content;
}

async function generateAIRemark(username, albums) {
  if (!albums || !albums.length) return "No albums to analyze.";

  const formattedAlbums = albums.slice(0, 25).map(a => ({
    album: a.name,
    artist: a.artist.name,
    tags: []
  }));

  try {
    const text = await getAIRemark({ username, albums: formattedAlbums });
    return text;
  } catch (err) {
    console.error(err);
    return "Your taste broke the AI.";
  }
}

function typeText(el, text, speed = 18) {
  el.textContent = "";
  let i = 0;

  const interval = setInterval(() => {
    el.textContent += text[i];
    i++;
    if (i >= text.length) clearInterval(interval);
  }, speed);
}

// ===== INIT & ANIMATE =====

async function initUserSummary(username, topAlbums) {
  if (!username) return;

  const profile = await fetchUserProfile(username);

  // Use default avatar if none is available
  const avatar =
    profile.user.image.find(img => img.size === "extralarge")?.["#text"] ||
    "https://lastfm.freetls.fastly.net/i/u/avatar170s/818148bf682d429dc215c1705eb27b98.png";

  const playcount = profile.user.playcount || 0;

  // Generate AI remark
  const remark = await generateAIRemark(username, topAlbums);

  showUserSummaryPanel({
    username,
    avatar,
    remark,
    playcount
  });
}


initVinyls();
vinyls.forEach(vinyl => {
  vinyl.castShadow = true;
  vinyl.receiveShadow = true;
});

animate();
