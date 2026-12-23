"""Lance la vraie commande avec de vrais serveurs, et un faux « open » qui note ce qui serait ouvert.
Usage : python3 perso/projet/test_projet.py"""
import json, os, signal, socket, subprocess, sys, tempfile, time, unittest

ICI = os.path.dirname(os.path.abspath(__file__))


def port_libre():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def ecoute(port):
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


class Projet(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        self.dossier = os.path.join(self.t.name, "app")
        os.makedirs(self.dossier + "/web")
        self.journal = self.t.name + "/journal"
        with open(self.t.name + "/open", "w") as f:
            f.write(f'#!/bin/sh\necho "$@" >> "{self.journal}"\n')
        os.chmod(self.t.name + "/open", 0o755)
        self.port = port_libre()

    def ecrire(self, **serveur):
        serveur = {"dossier": "web", "commande": f"sleep 1; {sys.executable} -m http.server {self.port} --bind 127.0.0.1", "port": self.port, **serveur}
        with open(self.t.name + "/p.json", "w") as f:
            json.dump({"app": {"titre": "App", "dossier": self.dossier, "editeur": "Editeur", "serveur": serveur, "pages": ["https://example.com/"]}}, f)

    def demarrer(self, *arguments):
        env = {**os.environ, "PROJET_CONFIG": self.t.name + "/p.json", "PROJET_OPEN": self.t.name + "/open", "PROJET_DELAI": "15"}
        p = subprocess.Popen([ICI + "/projet", *arguments], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
        self.addCleanup(lambda: p.poll() is None and os.killpg(p.pid, signal.SIGKILL))
        self.addCleanup(p.stdout.close)
        return p

    def ouvert(self):
        if not os.path.exists(self.journal): return []
        with open(self.journal) as f: return f.read().splitlines()

    def attendre(self, condition):
        fin = time.monotonic() + 15
        while time.monotonic() < fin:
            if condition(): return
            time.sleep(0.1)
        self.fail("rien après 15 s")

    def pages(self):
        return f"-a Cra https://example.com/ http://localhost:{self.port}/"

    def test_ouvre_les_pages_quand_le_serveur_repond_puis_ctrl_c_l_arrete(self):
        self.ecrire()
        p = self.demarrer("app")
        self.attendre(lambda: self.ouvert())
        self.assertEqual(self.ouvert(), [f"-a Editeur {self.dossier}"], "l'éditeur d'abord, pas de page avant la réponse")
        self.attendre(lambda: len(self.ouvert()) == 2)
        self.assertEqual(self.ouvert()[1], self.pages())
        os.killpg(p.pid, signal.SIGINT)
        self.assertEqual(p.wait(15), 0)
        self.assertFalse(ecoute(self.port))

    def test_fermer_le_terminal_arrete_le_serveur(self):
        self.ecrire()
        p = self.demarrer("app")
        self.attendre(lambda: len(self.ouvert()) == 2)
        os.kill(p.pid, signal.SIGHUP)
        p.wait(15)
        self.attendre(lambda: not ecoute(self.port))

    def test_serveur_deja_lance_rouvre_seulement_les_pages(self):
        self.ecrire()
        s = subprocess.Popen([sys.executable, "-m", "http.server", str(self.port), "--bind", "127.0.0.1"], cwd=self.dossier + "/web", stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(s.wait); self.addCleanup(s.kill)
        self.attendre(lambda: ecoute(self.port))
        p = self.demarrer("app")
        self.assertIn("tourne déjà", p.communicate(timeout=15)[0])
        self.assertEqual(self.ouvert()[1], self.pages())
        self.assertIsNone(s.poll(), "le serveur déjà lancé continue")

    def test_port_pris_par_un_autre_programme(self):
        self.ecrire()
        s = subprocess.Popen([sys.executable, "-m", "http.server", str(self.port), "--bind", "127.0.0.1"], cwd="/", stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(s.wait); self.addCleanup(s.kill)
        self.attendre(lambda: ecoute(self.port))
        p = self.demarrer("app")
        self.assertIn("déjà pris", p.communicate(timeout=15)[0])
        self.assertEqual((p.returncode, self.ouvert()), (1, []))

    def test_installation_manquante_et_serveur_en_erreur(self):
        self.ecrire(besoin={"chemin": "node_modules", "commande": "npm install"})
        p = self.demarrer("app")
        self.assertIn("npm install", p.communicate(timeout=15)[0])
        self.assertEqual(self.ouvert(), [])
        self.ecrire(commande="exit 3")
        self.assertIn("code 3", self.demarrer("app").communicate(timeout=15)[0])
        self.assertEqual(len(self.ouvert()), 1, "pas de page quand le serveur échoue")

    def test_liste_nom_inconnu_et_exemple(self):
        self.ecrire()
        self.assertIn(f"projet app          App (port {self.port})", self.demarrer().communicate(timeout=15)[0])
        self.assertIn("Projets : app", self.demarrer("autre").communicate(timeout=15)[0])
        with open(ICI + "/projets.example.json") as f: self.assertIn("monsite", json.load(f))


if __name__ == "__main__":
    unittest.main()
